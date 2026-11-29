use axum::{extract::{Query, State}, http::{HeaderMap, StatusCode}, Json};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};

use crate::{bad, now_ms, user_of, ApiError, Db};

const DAY_MS: i64 = 86_400_000;
const CHEST_GEMS: i64 = 40;

pub fn migrate(db: &Connection) -> rusqlite::Result<()> {
    let has_tier: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM pragma_table_info('league') WHERE name = 'tier')",
        [], |row| row.get(0),
    )?;
    if !has_tier {
        db.execute("ALTER TABLE league ADD COLUMN tier INTEGER NOT NULL DEFAULT 1 CHECK(tier BETWEEN 0 AND 2)", [])?;
    }
    db.execute_batch(
        "CREATE INDEX IF NOT EXISTS league_standings ON league(week, tier, xp DESC, user_id);
         CREATE TABLE IF NOT EXISTS chest_claims (
           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
           day TEXT NOT NULL,
           claimed_at INTEGER NOT NULL,
           PRIMARY KEY(user_id, day)
         );",
    )
}

pub fn elapsed_week(db: &Connection, now: i64, offset: i32) -> Result<Vec<String>, ApiError> {
    let (today, _) = local_day(db, now, offset)?;
    let mut stmt = db.prepare(
        "WITH RECURSIVE days(n) AS (VALUES(0) UNION ALL SELECT n+1 FROM days WHERE n < 6)
         SELECT date(?1, '-6 days', 'weekday 1', '+' || n || ' days') AS day
         FROM days WHERE day <= ?1 ORDER BY n",
    )?;
    let days = stmt.query_map([today], |row| row.get(0))?.collect::<rusqlite::Result<_>>()?;
    Ok(days)
}

fn tier_for(db: &Connection, user: i64, week: &str) -> rusqlite::Result<(i64, i64)> {
    let previous: Option<(String, i64, i64)> = db.query_row(
        "SELECT week, tier, xp FROM league WHERE user_id = ?1 AND week < ?2 AND xp > 0 ORDER BY week DESC LIMIT 1",
        params![user, week], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    ).optional()?;
    let assigned: Option<i64> = db.query_row(
        "SELECT tier FROM league WHERE user_id = ?1 AND week = ?2 AND xp > 0",
        params![user, week], |row| row.get(0),
    ).optional()?;
    if let Some(assigned) = assigned {
        let prior_tier = previous.as_ref().map_or(1, |(_, tier, _)| *tier);
        return Ok((assigned, assigned - prior_tier));
    }
    let Some((prev_week, tier, xp)) = previous else { return Ok((1, 0)); };
    let (ahead, size): (i64, i64) = db.query_row(
        "SELECT count(*) FILTER (WHERE xp > ?3 OR (xp = ?3 AND user_id < ?4)), count(*)
         FROM league WHERE week = ?1 AND tier = ?2 AND xp > 0",
        params![prev_week, tier, xp, user], |row| Ok((row.get(0)?, row.get(1)?)),
    )?;
    let rank = ahead + 1;
    let next = (tier + if rank <= 5 { 1 } else if rank > size - 3 { -1 } else { 0 }).clamp(0, 2);
    Ok((next, next - tier))
}

pub fn record_week(db: &Connection, user: i64, week: &str, xp: i64) -> rusqlite::Result<()> {
    if xp == 0 { return Ok(()); }
    let (tier, _) = tier_for(db, user, week)?;
    db.execute(
        "INSERT INTO league (user_id, week, xp, tier) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT(user_id, week) DO UPDATE SET xp = max(xp, excluded.xp)",
        params![user, week, xp, tier],
    )?;
    Ok(())
}

pub async fn weekly(State(db): State<Db>, headers: HeaderMap, Query(time): Query<LocalTime>) -> Result<Json<Value>, ApiError> {
    let db = db.lock().unwrap();
    let user = user_of(&db, &headers)?;
    let week = &elapsed_week(&db, now_ms(), time.offset)?[0];
    Ok(Json(standings(&db, user, week)?))
}

fn standings(db: &Connection, user: i64, week: &str) -> rusqlite::Result<Value> {
    let (tier, movement) = tier_for(db, user, week)?;
    let mut stmt = db.prepare(
        "WITH ranked AS (
           SELECT u.name, l.user_id, l.xp, row_number() OVER (ORDER BY l.xp DESC, u.id) AS rank
           FROM league l JOIN users u ON u.id = l.user_id WHERE l.week = ?1 AND l.tier = ?2 AND l.xp > 0
         ) SELECT name, user_id, xp, rank FROM ranked WHERE rank <= 50 OR user_id = ?3 ORDER BY rank",
    )?;
    let rows = stmt.query_map(params![week, tier, user], |row| {
        Ok(json!({ "name": row.get::<_, String>(0)?, "me": row.get::<_, i64>(1)? == user,
                    "xp": row.get::<_, i64>(2)?, "rank": row.get::<_, i64>(3)? }))
    })?.collect::<Result<Vec<_>, _>>()?;
    Ok(json!({ "week": week, "tier": tier, "movement": movement, "rows": rows }))
}

#[derive(Deserialize)]
pub struct LocalTime {
    #[serde(default)]
    offset: i32,
}

fn local_day(db: &Connection, now: i64, offset: i32) -> Result<(String, i64), ApiError> {
    if !(-720..=840).contains(&offset) { return Err(bad("offset: outside supported time zones")); }
    let offset = i64::from(offset) * 60_000; // positive east of UTC
    let local = now + offset;
    let start = local.div_euclid(DAY_MS) * DAY_MS - offset;
    let day = db.query_row("SELECT date(?1, 'unixepoch')", [local / 1000], |row| row.get(0))?;
    Ok((day, start))
}

fn load_progress(db: &Connection, user: i64) -> Result<(Value, i64), ApiError> {
    let row: Option<(String, i64)> = db.query_row(
        "SELECT state, updated_at FROM progress WHERE user_id = ?1", [user],
        |row| Ok((row.get(0)?, row.get(1)?)),
    ).optional()?;
    Ok(row.map_or((Value::Null, 0), |(state, at)| (serde_json::from_str(&state).unwrap_or(Value::Null), at)))
}

fn progress(state: &Value, day: &str, start: i64, now: i64) -> (i64, bool) {
    let xp = state["xpByDay"][day].as_i64().unwrap_or(0);
    let lesson = state["lessons"].as_object().is_some_and(|lessons| lessons.values().any(|record| {
        record["lastAt"].as_i64().is_some_and(|at| (start..=now).contains(&at))
    }));
    (xp, lesson)
}

fn claimed(db: &Connection, user: i64, day: &str) -> rusqlite::Result<bool> {
    db.query_row(
        "SELECT EXISTS(SELECT 1 FROM chest_claims WHERE user_id = ?1 AND day = ?2)", params![user, day], |row| row.get(0),
    )
}

fn advance_wallet(state: &mut Value, now: i64) {
    state["walletRev"] = json!(state["walletRev"].as_u64().unwrap_or(0).saturating_add(1));
    state["walletAt"] = json!(now);
    state["walletDeviceId"] = json!("server");
}

pub fn restore_chest_rewards(db: &Connection, user: i64, state: &mut Value, now: i64) -> Result<i64, ApiError> {
    let (last_receipt, last_day, missing): (Option<i64>, Option<String>, i64) = db.query_row(
        "SELECT max(claimed_at), max(day), count(*) FILTER (WHERE claimed_at > coalesce(
             (SELECT max(claimed_at) FROM chest_claims WHERE user_id = ?1
              AND (claimed_at = ?2 OR (?2 IS NULL AND day = ?3))), 0))
         FROM chest_claims WHERE user_id = ?1",
        params![user, state["chestReceipt"].as_i64(), state["chestDay"].as_str()],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )?;
    if let Some(receipt) = last_receipt {
        let bonus = missing * CHEST_GEMS;
        let gems = state["gems"].as_i64().unwrap_or(0);
        let day = last_day.filter(|day| day.as_str() > state["chestDay"].as_str().unwrap_or(""));
        if bonus != 0 || day.is_some() || state["chestReceipt"].as_i64() != Some(receipt) {
            advance_wallet(state, now);
        }
        state["gems"] = json!(gems.saturating_add(bonus));
        state["chestReceipt"] = json!(receipt);
        if let Some(day) = day {
            state["chestDay"] = json!(day);
        }
        return Ok(bonus);
    }
    Ok(0)
}

pub async fn quests(State(db): State<Db>, headers: HeaderMap, Query(time): Query<LocalTime>) -> Result<Json<Value>, ApiError> {
    let db = db.lock().unwrap();
    let user = user_of(&db, &headers)?;
    let now = now_ms();
    let (day, start) = local_day(&db, now, time.offset)?;
    let (state, _) = load_progress(&db, user)?;
    let (xp, lesson) = progress(&state, &day, start, now);
    let opened = claimed(&db, user, &day)? || state["chestDay"].as_str() == Some(&day);
    Ok(Json(json!({ "day": day, "xp": xp, "lesson": lesson, "claimed": opened, "reward": CHEST_GEMS })))
}

#[derive(Deserialize)]
pub struct Claim {
    day: String,
    offset: i32,
    base: Option<i64>,
}

pub async fn chest(State(db): State<Db>, headers: HeaderMap, Json(claim): Json<Claim>) -> Result<Json<Value>, ApiError> {
    let mut db = db.lock().unwrap();
    let user = user_of(&db, &headers)?;
    Ok(Json(claim_reward(&mut db, user, claim, now_ms())?))
}

fn claim_reward(db: &mut Connection, user: i64, claim: Claim, now: i64) -> Result<Value, ApiError> {
    let (day, start) = local_day(db, now, claim.offset)?;
    if day != claim.day { return Err(bad("chest: only today's chest can be opened")); }
    let tx = db.transaction()?;
    if claimed(&tx, user, &day)? {
        return Err(ApiError(StatusCode::CONFLICT, "chest already opened".into()));
    }
    let (mut state, updated_at) = load_progress(&tx, user)?;
    if claim.base.is_some_and(|base| base != updated_at) {
        return Err(ApiError(StatusCode::CONFLICT, "progress changed on another device".into()));
    }
    if state["chestDay"].as_str() == Some(&day) {
        return Err(ApiError(StatusCode::CONFLICT, "chest already opened".into()));
    }
    let (xp, lesson) = progress(&state, &day, start, now);
    if xp < 30 || !lesson {
        return Err(ApiError(StatusCode::UNPROCESSABLE_ENTITY, "daily quests are incomplete".into()));
    }
    let gems = state["gems"].as_i64().filter(|n| (0..=i64::from(i32::MAX)).contains(n)).ok_or_else(|| bad("gems: invalid balance"))? + CHEST_GEMS;
    state["gems"] = json!(gems);
    state["chestDay"] = json!(day);
    let version = now.max(updated_at + 1);
    state["chestReceipt"] = json!(version);
    advance_wallet(&mut state, now);
    tx.execute("INSERT INTO chest_claims (user_id, day, claimed_at) VALUES (?1, ?2, ?3)", params![user, day, version])?;
    tx.execute("UPDATE progress SET state = ?1, updated_at = ?2 WHERE user_id = ?3", params![state.to_string(), version, user])?;
    tx.commit()?;
    Ok(json!({
        "day": day, "gems": gems, "reward": CHEST_GEMS, "updatedAt": version,
        "walletRev": state["walletRev"], "walletAt": state["walletAt"], "walletDeviceId": state["walletDeviceId"],
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn database() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        crate::migrate(&db).unwrap();
        for id in 1..=16 {
            db.execute("INSERT INTO users (id, name, password, created_at) VALUES (?1, ?2, '', 0)", params![id, format!("User {id}")]).unwrap();
        }
        migrate(&db).unwrap();
        migrate(&db).unwrap();
        db
    }

    #[test]
    fn weekly_rank_rolls_over_from_the_previous_tier_and_uses_monday_utc() {
        let db = database();
        let monday: i64 = db.query_row("SELECT unixepoch('2026-11-23') * 1000", [], |r| r.get(0)).unwrap();
        assert_eq!(elapsed_week(&db, monday, 0).ok().unwrap()[0], "2026-11-23");
        assert_eq!(elapsed_week(&db, monday - 1, 0).ok().unwrap()[0], "2026-11-16");
        for user in 1..=15 {
            record_week(&db, user, "2026-11-16", 25).unwrap();
        }
        assert_eq!(tier_for(&db, 1, "2026-11-23").unwrap(), (2, 1));
        assert_eq!(tier_for(&db, 8, "2026-11-23").unwrap(), (1, 0));
        assert_eq!(tier_for(&db, 15, "2026-11-23").unwrap(), (0, -1));
        assert_eq!(tier_for(&db, 16, "2026-11-23").unwrap(), (1, 0));
        record_week(&db, 1, "2026-11-23", 100).unwrap();
        record_week(&db, 1, "2026-11-23", 10).unwrap();
        record_week(&db, 8, "2026-11-23", 300).unwrap();
        let result = standings(&db, 1, "2026-11-23").unwrap();
        assert_eq!(result["rows"], json!([{ "rank": 1, "me": true, "name": "User 1", "xp": 100 }]));
        assert_eq!(result["tier"], 2);
        assert_eq!(result["movement"], 1);
    }

    #[test]
    fn late_previous_week_xp_does_not_hide_an_assigned_league_score() {
        let db = database();
        let previous = "2026-11-16";
        let current = "2026-11-23";
        for user in 1..=15 {
            record_week(&db, user, previous, 25).unwrap();
        }
        record_week(&db, 5, current, 15).unwrap();
        assert_eq!(standings(&db, 5, current).unwrap()["tier"], 2);

        record_week(&db, 8, previous, 50).unwrap();
        let standings_before_upload = standings(&db, 5, current).unwrap();
        assert_eq!(standings_before_upload["rows"][0]["xp"], 15);
        record_week(&db, 5, current, 30).unwrap();
        let result = standings(&db, 5, current).unwrap();
        assert_eq!(result["tier"], 2);
        assert_eq!(result["movement"], 1);
        assert_eq!(result["rows"], json!([{ "rank": 1, "me": true, "name": "User 5", "xp": 30 }]));
    }

    #[test]
    fn sunday_xp_counts_in_the_local_week_after_monday_utc() {
        let db = database();
        let now: i64 = db.query_row("SELECT unixepoch('2026-11-23 02:00') * 1000", [], |r| r.get(0)).unwrap();
        let local = elapsed_week(&db, now, -300).ok().unwrap();
        assert_eq!((local[0].as_str(), local.last().unwrap().as_str()), ("2026-11-16", "2026-11-22"));
        let state = json!({ "xp": 45, "streak": 0, "bestStreak": 0,
            "xpByDay": { "2026-11-22": 30, "2026-11-23": 15 }, "words": {}, "lessons": {}, "achievements": {} });
        assert_eq!(crate::validate::check(&state, &local).unwrap().week_xp, 30);
        let utc = elapsed_week(&db, now, 0).ok().unwrap();
        assert_eq!(utc, ["2026-11-23"]);
        assert_eq!(crate::validate::check(&state, &utc).unwrap().week_xp, 15);
        assert!(elapsed_week(&db, now, 1441).is_err());
        assert!(elapsed_week(&db, now, -1441).is_err());
    }

    #[test]
    fn chest_checks_date_and_activity_and_pays_once_in_one_transaction() {
        let mut db = database();
        let now: i64 = db.query_row("SELECT unixepoch('2026-11-23 23:30') * 1000", [], |r| r.get(0)).unwrap();
        let claim = || Claim { day: "2026-11-24".into(), offset: 120, base: Some(now) };
        let past = Claim { day: "2026-11-23".into(), offset: 120, base: None };
        assert_eq!(claim_reward(&mut db, 1, past, now).err().unwrap().0, StatusCode::BAD_REQUEST);
        assert!(local_day(&db, now, 999).is_err());
        let save = |db: &Connection, xp, last_at| {
            db.execute(
                "INSERT INTO progress (user_id, state, xp, streak, updated_at) VALUES (1, ?1, ?2, 0, ?3)
                 ON CONFLICT(user_id) DO UPDATE SET state = excluded.state, xp = excluded.xp",
                params![json!({ "xpByDay": { "2026-11-24": xp }, "gems": 500, "lessons": { "hsk1-u1-l1": { "lastAt": last_at } } }).to_string(), xp, now],
            ).unwrap();
        };
        save(&db, 10, now);
        assert_eq!(claim_reward(&mut db, 1, claim(), now).err().unwrap().0, StatusCode::UNPROCESSABLE_ENTITY);
        save(&db, 30, now + 1);
        assert_eq!(claim_reward(&mut db, 1, claim(), now).err().unwrap().0, StatusCode::UNPROCESSABLE_ENTITY);
        save(&db, 30, now);
        let stale = Claim { base: Some(now - 1), ..claim() };
        assert_eq!(claim_reward(&mut db, 1, stale, now).err().unwrap().0, StatusCode::CONFLICT);
        let result = claim_reward(&mut db, 1, claim(), now).ok().unwrap();
        assert_eq!(result["gems"], 540);
        assert_eq!(result["updatedAt"], now + 1);
        assert_eq!(result["walletRev"], 1);
        assert_eq!(result["walletAt"], now);
        assert_eq!(result["walletDeviceId"], "server");
        assert_eq!(claim_reward(&mut db, 1, claim(), now).err().unwrap().0, StatusCode::CONFLICT);
        let (saved, _) = load_progress(&db, 1).ok().unwrap();
        assert_eq!(saved["gems"], 540);
        assert_eq!(saved["walletRev"], 1);
        assert_eq!(saved["chestDay"], "2026-11-24");
        let mut more_xp = json!({ "xp": 60, "gems": 520 });
        assert_eq!(restore_chest_rewards(&db, 1, &mut more_xp, now).ok(), Some(40));
        assert_eq!(more_xp["gems"], 560);
        assert_eq!(more_xp["chestReceipt"], now + 1);
        assert_eq!(more_xp["chestDay"], "2026-11-24");
        more_xp["gems"] = json!(360);
        more_xp["walletRev"] = json!(2);
        more_xp["walletAt"] = json!(now + 10);
        assert_eq!(restore_chest_rewards(&db, 1, &mut more_xp, now + 20).ok(), Some(0));
        assert_eq!(more_xp["gems"], 360);
        assert_eq!(more_xp["walletRev"], 2);
        assert_eq!(more_xp["walletAt"], now + 10);
        let mut old_client = json!({ "gems": 540, "chestDay": "2026-11-24" });
        assert_eq!(restore_chest_rewards(&db, 1, &mut old_client, now).ok(), Some(0));
        assert_eq!(old_client["chestReceipt"], now + 1);
    }
}

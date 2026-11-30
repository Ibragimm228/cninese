//! Mòlì sync server: accounts, progress, exam history and a real weekly league.

mod auth;
mod exam;
mod login_limit;
mod motivation;
mod password_reset;
mod validate;

use std::{
    net::{IpAddr, SocketAddr},
    sync::{Arc, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use axum::{
    extract::{DefaultBodyLimit, Query, State},
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
    Extension, Json, Router,
};
use rand::RngCore;
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tower_http::{cors::{AllowOrigin, CorsLayer}, limit::RequestBodyLimitLayer};

type Db = Arc<Mutex<Connection>>;

#[derive(Debug)]
struct ApiError(StatusCode, String);

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        (self.0, Json(json!({ "error": self.1 }))).into_response()
    }
}

impl From<rusqlite::Error> for ApiError {
    fn from(e: rusqlite::Error) -> Self {
        eprintln!("database error: {e}");
        ApiError(StatusCode::INTERNAL_SERVER_ERROR, "database error".into())
    }
}

fn bad(msg: impl Into<String>) -> ApiError {
    ApiError(StatusCode::BAD_REQUEST, msg.into())
}

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn migrate(db: &Connection) -> rusqlite::Result<()> {
    db.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS users (
           id INTEGER PRIMARY KEY,
           name TEXT NOT NULL UNIQUE COLLATE NOCASE,
           password TEXT NOT NULL,
           created_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS sessions (
           token_hash TEXT PRIMARY KEY,
           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
           created_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS progress (
           user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
           state TEXT NOT NULL,
           xp INTEGER NOT NULL,
           streak INTEGER NOT NULL,
           updated_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS league (
           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
           week TEXT NOT NULL,
           xp INTEGER NOT NULL,
           PRIMARY KEY (user_id, week)
         );",
    )?;
    auth::migrate(db)
}

fn hash_token(token: &str) -> String {
    Sha256::digest(token.as_bytes()).iter().map(|b| format!("{b:02x}")).collect()
}

fn random_token() -> String {
    let mut raw = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut raw);
    raw.iter().map(|b| format!("{b:02x}")).collect()
}

const SESSION_TTL_MS: i64 = 30 * 24 * 60 * 60 * 1000;

fn open_session(db: &Connection, user_id: i64) -> rusqlite::Result<String> {
    let token = random_token();
    let now = now_ms();
    db.execute("DELETE FROM sessions WHERE created_at <= ?1", [now - SESSION_TTL_MS])?;
    db.execute("INSERT INTO sessions (token_hash, user_id, created_at) VALUES (?1, ?2, ?3)", params![hash_token(&token), user_id, now])?;
    Ok(token)
}

fn bearer(headers: &HeaderMap) -> Option<&str> {
    headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .and_then(|v| v.strip_prefix("Bearer "))
}

fn user_of(db: &Connection, headers: &HeaderMap) -> Result<i64, ApiError> {
    let token = bearer(headers).ok_or(ApiError(StatusCode::UNAUTHORIZED, "sign in first".into()))?;
    db.query_row("SELECT user_id FROM sessions WHERE token_hash = ?1 AND created_at > ?2", params![hash_token(token), now_ms() - SESSION_TTL_MS], |r| r.get(0))
        .optional()?
        .ok_or(ApiError(StatusCode::UNAUTHORIZED, "session expired".into()))
}

async fn logout(State(db): State<Db>, headers: HeaderMap) -> Result<StatusCode, ApiError> {
    let db = db.lock().unwrap();
    user_of(&db, &headers)?;
    if let Some(token) = bearer(&headers) {
        db.execute("DELETE FROM sessions WHERE token_hash = ?1", [hash_token(token)])?;
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn logout_all(State(db): State<Db>, headers: HeaderMap) -> Result<StatusCode, ApiError> {
    let db = db.lock().unwrap();
    let user = user_of(&db, &headers)?;
    db.execute("DELETE FROM sessions WHERE user_id = ?1", [user])?;
    Ok(StatusCode::NO_CONTENT)
}

fn allowed_origin(origin: &HeaderValue) -> bool {
    let Ok(origin) = origin.to_str() else { return false };
    if matches!(origin, "https://chinesee.mom" | "https://www.chinesee.mom") {
        return true;
    }
    origin.strip_prefix("https://").and_then(|host| host.strip_suffix(".vercel.app")).is_some_and(|prefix| {
        prefix.split('.').all(|label| !label.is_empty() && label.len() <= 63
            && !label.starts_with('-') && !label.ends_with('-')
            && label.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'))
    })
}

async fn get_progress(State(db): State<Db>, headers: HeaderMap) -> Result<Json<Value>, ApiError> {
    let db = db.lock().unwrap();
    let user = user_of(&db, &headers)?;
    let row: Option<(String, i64)> =
        db.query_row("SELECT state, updated_at FROM progress WHERE user_id = ?1", [user], |r| Ok((r.get(0)?, r.get(1)?))).optional()?;
    Ok(Json(match row {
        Some((state, updated_at)) => json!({ "state": serde_json::from_str::<Value>(&state).unwrap_or(Value::Null), "updatedAt": updated_at, "accountId": user.to_string() }),
        None => json!({ "state": null, "updatedAt": 0, "accountId": user.to_string() }),
    }))
}

#[derive(Deserialize)]
struct Snapshot {
    state: Value,
    #[serde(default)]
    offset: i32,
    /// `updatedAt` of the copy this device last saw; 0 when it has seen none
    #[serde(default)]
    base: i64,
}

async fn put_progress(State(db): State<Db>, headers: HeaderMap, Json(mut s): Json<Snapshot>) -> Result<Json<Value>, ApiError> {
    if s.state.to_string().len() > validate::MAX_SNAPSHOT_BYTES {
        return Err(ApiError(StatusCode::PAYLOAD_TOO_LARGE, "snapshot is too large".into()));
    }
    let now = now_ms();
    let mut db = db.lock().unwrap();
    let user = user_of(&db, &headers)?;
    let tx = db.transaction()?;
    let week = motivation::elapsed_week(&tx, now, s.offset)?;
    let summary = validate::check(&s.state, &week).map_err(bad)?;
    let stored: Option<i64> = tx.query_row("SELECT updated_at FROM progress WHERE user_id = ?1", [user], |r| r.get(0)).optional()?;
    if stored.is_some_and(|at| at != s.base) {
        return Err(ApiError(StatusCode::CONFLICT, "progress changed on another device".into()));
    }
    let chest_bonus = motivation::restore_chest_rewards(&tx, user, &mut s.state, now)?;
    let updated_at = now.max(stored.unwrap_or(0) + 1);
    tx.execute(
        "INSERT INTO progress (user_id, state, xp, streak, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(user_id) DO UPDATE SET state = ?2, xp = ?3, streak = ?4, updated_at = ?5",
        params![user, s.state.to_string(), summary.xp, summary.streak, updated_at],
    )?;
    motivation::record_week(&tx, user, &week[0], summary.week_xp)?;
    tx.commit()?;
    Ok(Json(json!({
        "updatedAt": updated_at, "chestBonus": chest_bonus, "chestReceipt": s.state["chestReceipt"],
        "chestDay": s.state["chestDay"],
        "walletRev": s.state["walletRev"], "walletAt": s.state["walletAt"], "walletDeviceId": s.state["walletDeviceId"],
    })))
}

#[derive(Deserialize)]
struct LeagueQuery {
    week: String,
}

async fn league(State(db): State<Db>, headers: HeaderMap, Query(q): Query<LeagueQuery>) -> Result<Json<Value>, ApiError> {
    let db = db.lock().unwrap();
    let me = user_of(&db, &headers).ok();
    let mut stmt = db.prepare(
        "SELECT u.id, u.name, l.xp FROM league l JOIN users u ON u.id = l.user_id WHERE l.week = ?1 ORDER BY l.xp DESC, u.id LIMIT 50",
    )?;
    let rows = stmt
        .query_map([q.week], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?, r.get::<_, i64>(2)?)))?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(Json(json!(rows.iter().map(|(id, name, xp)| json!({ "name": name, "xp": xp, "me": Some(*id) == me })).collect::<Vec<_>>())))
}

#[tokio::main]
async fn main() {
    let path = std::env::var("DATABASE_PATH").unwrap_or_else(|_| "moli.db".into());
    let conn = Connection::open(&path).expect("open database");
    migrate(&conn).expect("migrate database");
    exam::migrate(&conn).expect("migrate exam history");
    login_limit::migrate(&conn).expect("migrate login limits");
    motivation::migrate(&conn).expect("migrate motivation");
    let trusted_proxies = match std::env::var("TRUSTED_PROXY") {
        Ok(value) if !value.trim().is_empty() => value.split(',')
            .map(|ip| ip.trim().parse::<IpAddr>().map(|ip| ip.to_canonical()))
            .collect::<Result<Vec<_>, _>>().expect("TRUSTED_PROXY must list IP addresses"),
        Ok(_) | Err(std::env::VarError::NotPresent) => Vec::new(),
        Err(e) => panic!("invalid TRUSTED_PROXY: {e}"),
    };
    let app = Router::new()
        .route("/api/health", get(|| async { "ok" }))
        .merge(auth::routes())
        .merge(password_reset::routes(password_reset::Mailer::from_env()))
        .route("/api/logout", post(logout))
        .route("/api/logout-all", post(logout_all))
        .route("/api/progress", get(get_progress).put(put_progress)
            .layer(DefaultBodyLimit::max(validate::MAX_SNAPSHOT_BYTES + 4096)))
        .route("/api/league", get(league))
        .route("/api/league/weekly", get(motivation::weekly))
        .route("/api/quests", get(motivation::quests))
        .route("/api/chest/claim", post(motivation::chest))
        .route("/api/exam", get(exam::history).post(exam::record))
        .layer(Extension(login_limit::TrustedProxies(trusted_proxies, std::env::var("TRUSTED_PROXY_HOST").ok().filter(|host| !host.trim().is_empty()))))
        .layer(RequestBodyLimitLayer::new(validate::MAX_SNAPSHOT_BYTES + 4096))
        .layer(CorsLayer::new().allow_origin(AllowOrigin::predicate(|origin, _| allowed_origin(origin))).allow_methods([Method::GET, Method::POST, Method::PUT]).allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]))
        .with_state(Arc::new(Mutex::new(conn)));
    let port: u16 = std::env::var("PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(8787);
    let listener = tokio::net::TcpListener::bind(SocketAddr::from(([0, 0, 0, 0], port))).await.expect("bind port");
    println!("moli-server listening on :{port}, database {path}");
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>()).with_graceful_shutdown(async { let _ = tokio::signal::ctrl_c().await; }).await.expect("serve");
}

#[cfg(test)]
mod auth_tests {
    use super::*;

    #[tokio::test]
    async fn sessions_expire_and_sign_out_all_revokes_only_the_calling_account() {
        let db = Connection::open_in_memory().unwrap();
        migrate(&db).unwrap();
        db.execute("INSERT INTO users (id, name, password, created_at) VALUES (1, 'One', '', 0), (2, 'Two', '', 0)", []).unwrap();
        let headers = |token| {
            let mut headers = HeaderMap::new();
            headers.insert(header::AUTHORIZATION, format!("Bearer {token}").parse().unwrap());
            headers
        };
        let expired = open_session(&db, 1).unwrap();
        db.execute("UPDATE sessions SET created_at = ?1 WHERE token_hash = ?2", params![now_ms() - SESSION_TTL_MS, hash_token(&expired)]).unwrap();
        assert_eq!(user_of(&db, &headers(expired)).unwrap_err().0, StatusCode::UNAUTHORIZED);
        let current = headers(open_session(&db, 1).unwrap());
        let second = headers(open_session(&db, 1).unwrap());
        let unrelated = headers(open_session(&db, 2).unwrap());
        let db = Arc::new(Mutex::new(db));
        assert_eq!(logout_all(State(db.clone()), current.clone()).await.unwrap(), StatusCode::NO_CONTENT);
        let db = db.lock().unwrap();
        assert!(user_of(&db, &current).is_err());
        assert!(user_of(&db, &second).is_err());
        assert_eq!(user_of(&db, &unrelated).unwrap(), 2);
    }

    #[test]
    fn cors_only_accepts_allowed_https_hosts() {
        for origin in ["https://chinesee.mom", "https://www.chinesee.mom", "https://moli-git-branch.vercel.app"] {
            assert!(allowed_origin(&HeaderValue::from_static(origin)), "{origin}");
        }
        for origin in [
            "http://chinesee.mom", "https://evil.chinesee.mom", "https://vercel.app", "https://evil.vercel.app.example",
            "https://evil.example/a.vercel.app", "https://evil.example@a.vercel.app", "https://a.vercel.app:443", "null",
        ] {
            assert!(!allowed_origin(&HeaderValue::from_static(origin)), "{origin}");
        }
    }
}

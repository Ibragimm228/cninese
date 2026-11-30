//! The server never trusts a client's numbers: a snapshot is checked for shape and
//! plausibility before it is stored or counted towards the league.

use serde_json::Value;

pub const MAX_SNAPSHOT_BYTES: usize = 3 * 1024 * 1024;
const MAX_WORDS: usize = 5050;
const MAX_LESSONS: usize = 1500;
/// Most XP one day of honest study can bring.
const MAX_XP_PER_DAY: i64 = 2_000;

#[derive(Debug, PartialEq)]
pub struct Summary {
    pub xp: i64,
    pub streak: i64,
    pub week_xp: i64,
}

fn int(v: &Value, key: &str) -> Result<i64, String> {
    v.get(key).and_then(Value::as_i64).ok_or_else(|| format!("{key}: expected a whole number"))
}

fn is_day(s: &str) -> bool {
    let b = s.as_bytes();
    b.len() == 10 && b[4] == b'-' && b[7] == b'-' && b.iter().enumerate().all(|(i, c)| i == 4 || i == 7 || c.is_ascii_digit())
}

fn is_word_key(id: &str) -> bool {
    let slug = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit());
    if let Some(body) = ["w4-", "w5-", "w6-"].iter().find_map(|prefix| id.strip_prefix(prefix)) {
        return body.len() <= 80 && body.split('-').all(slug);
    }
    id.strip_prefix("w-").is_some_and(|body| {
        let mut parts = body.split('-');
        parts.next().is_some_and(slug) && parts.next().is_none_or(slug) && parts.next().is_none() && body.len() <= 80
    })
}

fn is_lesson_key(id: &str) -> bool {
    let (prefix, unit_max, lesson_max) = match id.strip_prefix("hsk") {
        Some(id) => match id.split_once('-') {
            Some(("1", rest)) => (rest, 3, 5),
            Some(("2", rest)) => (rest, 10, 5),
            Some(("3", rest)) => (rest, 15, 5),
            Some(("4", rest)) => (rest, 10, 15),
            Some(("5", rest)) => (rest, 13, 25),
            Some(("6", rest)) => (rest, 25, 25),
            _ => return false,
        },
        None => (id, 10, 5),
    };
    let in_range = |s: &str, max| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
        && !s.starts_with('0') && s.parse::<u8>().is_ok_and(|n| n <= max);
    let Some((unit, lesson)) = prefix.strip_prefix('u').and_then(|s| s.split_once('-')) else { return false };
    in_range(unit, unit_max) && (matches!(lesson, "review" | "test")
        || lesson.strip_prefix('l').is_some_and(|n| in_range(n, lesson_max)))
}

fn is_word_progress(value: &Value) -> bool {
    if !value.is_object() {
        return false;
    }
    let Some(card) = value.get("fsrs") else { return true; };
    let non_negative = |v: &Value, keys: &[&str]| keys.iter().all(|key| v[*key].as_u64().is_some());
    let legacy_schedule_number = |n: &Value| n.as_f64().is_some_and(|n| n >= 0.0 && n.fract() == 0.0);
    let Some(state) = card["state"].as_u64().filter(|state| *state <= 3) else { return false; };
    let stability = card["stability"].as_f64();
    let difficulty = card["difficulty"].as_f64();
    let recoverable_due = value.get("due").is_some_and(Value::is_null)
        && value.get("interval").is_some_and(Value::is_null) && value.get("reps").is_some_and(Value::is_null);
    non_negative(value, &["lastSeen", "correct", "wrong", "lapses"])
        && non_negative(card, &["elapsed_days", "learning_steps", "reps", "lapses"])
        && (legacy_schedule_number(&value["due"]) || recoverable_due)
        && legacy_schedule_number(&card["scheduled_days"])
        && if state == 0 {
            stability == Some(0.0) && difficulty == Some(0.0)
        } else {
            stability.is_some_and(|n| n > 0.0) && difficulty.is_some_and(|n| (1.0..=10.0).contains(&n))
        }
}

/// Checks a progress snapshot and reduces it to the figures the server itself relies on.
/// `week` is the list of day keys (YYYY-MM-DD) that make up the current league week.
pub fn check(state: &Value, week: &[String]) -> Result<Summary, String> {
    if !state.is_object() {
        return Err("state: expected an object".into());
    }
    let xp = int(state, "xp")?;
    let streak = int(state, "streak")?;
    let best = int(state, "bestStreak")?;
    if xp < 0 || streak < 0 || best < streak {
        return Err("xp and streak must be non-negative, and bestStreak at least streak".into());
    }
    let by_day = state.get("xpByDay").and_then(Value::as_object).ok_or("xpByDay: expected an object")?;
    let mut total = 0i64;
    let mut week_xp = 0i64;
    for (day, v) in by_day {
        let n = v.as_i64().ok_or("xpByDay: values must be whole numbers")?;
        if !is_day(day) || !(0..=MAX_XP_PER_DAY).contains(&n) {
            return Err(format!("xpByDay[{day}]: out of range"));
        }
        total += n;
        if week.contains(day) {
            week_xp += n;
        }
    }
    // XP is only ever earned on a day, so the total cannot exceed the daily log
    if xp > total {
        return Err("xp is larger than the sum of xpByDay".into());
    }
    if streak as usize > by_day.len() {
        return Err("streak is longer than the number of active days".into());
    }
    for key in ["words", "lessons", "achievements"] {
        if !state.get(key).is_some_and(Value::is_object) {
            return Err(format!("{key}: expected an object"));
        }
    }
    let words = state["words"].as_object().unwrap();
    let lessons = state["lessons"].as_object().unwrap();
    if words.len() > MAX_WORDS || words.iter().any(|(id, value)| !is_word_key(id) || !is_word_progress(value)) {
        return Err("words: invalid vocabulary progress".into());
    }
    if state.get("reviewDrift").is_some_and(|drift| {
        !drift.is_null() && !(drift["s"].as_f64().is_some_and(|s| (-1.0..=1.0).contains(&s))
            && drift["at"].as_u64().is_some())
    }) {
        return Err("reviewDrift: invalid state".into());
    }
    if lessons.len() > MAX_LESSONS || lessons.iter().any(|(id, value)| !is_lesson_key(id) || !value.is_object()) {
        return Err("lessons: invalid lesson progress".into());
    }
    if state.get("stories").is_some_and(|stories| {
        stories.as_object().is_none_or(|stories| {
            stories.len() > 1000 || stories.iter().any(|(id, value)| {
                id.len() > 64 || !id.split('-').all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_lowercase()))
                    || value.as_bool() != Some(true)
            })
        })
    }) {
        return Err("stories: invalid reader progress".into());
    }
    Ok(Summary { xp, streak, week_xp })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn week() -> Vec<String> {
        vec!["2026-11-23".into(), "2026-11-24".into()]
    }

    fn good() -> Value {
        json!({ "xp": 40, "streak": 2, "bestStreak": 3, "xpByDay": { "2026-11-20": 15, "2026-11-23": 10, "2026-11-24": 15 },
                "words": {}, "lessons": {}, "achievements": {} })
    }

    #[test]
    fn accepts_a_consistent_snapshot() {
        assert_eq!(check(&good(), &week()), Ok(Summary { xp: 40, streak: 2, week_xp: 25 }));
    }

    #[test]
    fn rejects_xp_that_was_never_earned() {
        let mut s = good();
        s["xp"] = json!(9000);
        assert!(check(&s, &week()).is_err());
    }

    #[test]
    fn rejects_impossible_days_and_streaks() {
        let mut s = good();
        s["xpByDay"]["2026-11-24"] = json!(50_000);
        assert!(check(&s, &week()).is_err());
        let mut s = good();
        s["streak"] = json!(30);
        s["bestStreak"] = json!(30);
        assert!(check(&s, &week()).is_err());
    }

    #[test]
    fn accepts_expanded_levels_alongside_legacy_progress() {
        let mut s = good();
        s["words"] = json!({ "w-g0w": { "correct": 1 }, "w-123-sense": { "correct": 2 } });
        s["lessons"] = json!({ "u1-l1": { "times": 2 }, "hsk1-u3-review": {}, "hsk2-u10-l4": {}, "hsk3-u15-test": {} });
        assert!(check(&s, &week()).is_ok());
        s["lessons"]["hsk4-u1-l1"] = json!({});
        s["lessons"]["hsk5-u13-test"] = json!({});
        s["lessons"]["hsk6-u25-l25"] = json!({});
        s["words"]["w6-hm5-kly-qaa"] = json!({ "correct": 1 });
        assert!(check(&s, &week()).is_ok());
        s["lessons"]["hsk6-u25-l26"] = json!({});
        assert!(check(&s, &week()).is_err());
        s["lessons"] = json!({});
        s["words"]["w-123-sense"] = json!(2);
        assert!(check(&s, &week()).is_err());
    }

    #[test]
    fn accepts_fsrs_cards_and_legacy_cards_together() {
        let mut s = good();
        s["words"] = json!({
            "w-old": { "reps": 5, "ease": 2.3, "interval": 9, "due": 1795496400000i64, "lastSeen": 1795490000000i64, "correct": 9, "wrong": 2, "lapses": 2 },
            "w-new": { "fsrs": { "stability": 0.9, "difficulty": 4.2, "elapsed_days": 1, "scheduled_days": 0, "learning_steps": 0, "reps": 3, "lapses": 1, "state": 3 },
                "due": 1795496400000i64, "lastSeen": 1795490000000i64, "correct": 2, "wrong": 1, "lapses": 1 },
        });
        s["reviewDrift"] = json!({ "s": -0.2, "at": 1795490000000i64 });
        assert!(check(&s, &week()).is_ok());
        s["words"]["w-new"]["fsrs"]["stability"] = json!(0);
        assert_eq!(check(&s, &week()).unwrap_err(), "words: invalid vocabulary progress");
        s["words"]["w-new"]["fsrs"]["stability"] = json!(0.9);
        s["reviewDrift"]["s"] = json!(2);
        assert_eq!(check(&s, &week()).unwrap_err(), "reviewDrift: invalid state");
    }

    #[test]
    fn accepts_transitional_fsrs_snapshots_with_oversized_legacy_schedules() {
        let mut s = good();
        s["words"]["w-legacy"] = json!({
            "fsrs": {"stability": 1e23, "difficulty": 3.0, "elapsed_days": 0, "scheduled_days": 1e23, "learning_steps": 0, "reps": 40, "lapses": 0, "state": 2},
            "due": 1e30, "lastSeen": 1795490000000i64, "correct": 40, "wrong": 0, "lapses": 0,
        });
        assert!(check(&s, &week()).is_ok());
        s["words"]["w-legacy"]["due"] = json!(0.5);
        assert_eq!(check(&s, &week()).unwrap_err(), "words: invalid vocabulary progress");
    }

    #[test]
    fn accepts_a_null_due_written_by_an_old_app_for_recovery_on_download() {
        let mut s = good();
        s["words"]["w-legacy"] = json!({
            "fsrs": {"stability": 3.0, "difficulty": 4.0, "elapsed_days": 0, "scheduled_days": 3, "learning_steps": 0, "reps": 2, "lapses": 0, "state": 2},
            "due": null, "lastSeen": 1795490000000i64, "correct": 3, "wrong": 0, "lapses": 0,
            "reps": null, "interval": null, "ease": null,
        });
        assert!(check(&s, &week()).is_ok());
        s["words"]["w-legacy"]["interval"] = json!(1);
        assert_eq!(check(&s, &week()).unwrap_err(), "words: invalid vocabulary progress");
    }

    #[test]
    fn full_vocabulary_with_long_review_history_fits_the_snapshot_budget() {
        let card = json!({
            "fsrs": {"stability": 22000.89827517, "difficulty": 5.317594723, "elapsed_days": 3200,
                "scheduled_days": 36500, "learning_steps": 0, "reps": 85000, "lapses": 14000, "state": 2},
            "due": 6872807148920i64, "lastSeen": 4239853548920i64, "fsrsReviewedAt": 4239853548920i64,
            "reps": 60000, "interval": 36500, "ease": 2.3587561346579127, "correct": 60000, "wrong": 25000, "lapses": 25000,
        });
        let mut s = good();
        s["words"] = Value::Object((0..5000).map(|i| (format!("w6-ph4-hc7-o09-{i}"), card.clone())).collect());
        let bytes = s.to_string().len();
        assert!(bytes > 1536 * 1024 && bytes < MAX_SNAPSHOT_BYTES);
        assert!(check(&s, &week()).is_ok());
    }

    #[test]
    fn validates_story_completion_markers_without_requiring_them_in_old_snapshots() {
        let mut s = good();
        assert!(check(&s, &week()).is_ok());
        s["stories"] = json!({ "two-apples": true, "borrowed-umbrella": true });
        assert!(check(&s, &week()).is_ok());
        for invalid in [json!([]), json!({ "two-apples": false }), json!({ "two--apples": true })] {
            s["stories"] = invalid;
            assert_eq!(check(&s, &week()).unwrap_err(), "stories: invalid reader progress");
        }
    }
}

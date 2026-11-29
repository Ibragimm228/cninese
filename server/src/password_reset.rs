use std::{env, net::SocketAddr, time::Duration};

use axum::{
    extract::{ConnectInfo, State},
    http::{HeaderMap, StatusCode},
    routing::{get, post},
    Extension, Json, Router,
};
use lettre::{
    message::Mailbox, transport::smtp::authentication::Credentials, Message, SmtpTransport,
    Transport,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Deserialize;
use serde_json::json;

use crate::{
    auth, bad, hash_token,
    login_limit::{self, TrustedProxies},
    now_ms, random_token, ApiError, Db,
};

const RESET_TTL_MS: i64 = 30 * 60 * 1000;
const RECIPIENT_COOLDOWN_MS: i64 = 5 * 60 * 1000;
const RECIPIENT_WINDOW_MS: i64 = 24 * 60 * 60 * 1000;
const RECIPIENT_CAP: i64 = 3;

#[derive(Clone)]
pub struct Mailer {
    transport: SmtpTransport,
    from: Mailbox,
}

impl Mailer {
    pub fn from_env() -> Option<Self> {
        let settings = [
            "SMTP_HOST",
            "SMTP_PORT",
            "SMTP_USERNAME",
            "SMTP_PASSWORD",
            "SMTP_FROM",
        ];
        let [host, port, username, password, from] =
            settings.map(|key| env::var(key).ok().filter(|v| !v.trim().is_empty()));
        let (Some(host), Some(port), Some(username), Some(password), Some(from)) =
            (host, port, username, password, from)
        else {
            return None;
        };
        let port = port
            .parse::<u16>()
            .ok()
            .filter(|port| *port != 0)
            .expect("invalid SMTP_PORT");
        let transport = if port == 465 {
            SmtpTransport::relay(&host)
        } else {
            SmtpTransport::starttls_relay(&host)
        }
        .expect("invalid SMTP_HOST")
        .port(port)
        .credentials(Credentials::new(username, password))
        .timeout(Some(Duration::from_secs(15)))
        .build();
        Some(Self {
            transport,
            from: from.parse().expect("invalid SMTP_FROM"),
        })
    }

    fn send(&self, address: String, token: String) {
        let Ok(to) = address.parse() else { return };
        let url = format!("https://chinesee.mom/reset-password#{token}");
        let message = Message::builder().from(self.from.clone()).to(to).subject("Moli password reset")
            .body(format!("Open this link to reset your Moli password within 30 minutes:\n\n{url}\n\nIf you didn't request this, ignore this message."));
        if message
            .ok()
            .is_none_or(|message| self.transport.send(&message).is_err())
        {
            eprintln!("password reset email could not be sent");
        }
    }
}

#[derive(Deserialize)]
struct ResetRequest {
    email: String,
}

#[derive(Deserialize)]
struct ResetPassword {
    token: String,
    password: String,
}

fn issue(db: &Connection, email: &str, now: i64) -> rusqlite::Result<Option<String>> {
    let tx = db.unchecked_transaction()?;
    tx.execute("DELETE FROM password_resets WHERE expires_at <= ?1", [now])?;
    tx.execute(
        "DELETE FROM password_reset_deliveries WHERE sent_at <= ?1",
        [now - RECIPIENT_WINDOW_MS],
    )?;
    let user: Option<i64> = tx
        .query_row("SELECT id FROM users WHERE email = ?1", [email], |r| {
            r.get(0)
        })
        .optional()?;
    let Some(user) = user else {
        tx.commit()?;
        return Ok(None);
    };
    let (count, last): (i64, Option<i64>) = tx.query_row(
        "SELECT COUNT(*), MAX(sent_at) FROM password_reset_deliveries WHERE user_id = ?1",
        [user],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )?;
    if count >= RECIPIENT_CAP || last.is_some_and(|last| last > now - RECIPIENT_COOLDOWN_MS) {
        tx.commit()?;
        return Ok(None);
    }
    let token = random_token();
    tx.execute(
        "INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?1, ?2, ?3)",
        params![hash_token(&token), user, now + RESET_TTL_MS],
    )?;
    tx.execute(
        "INSERT INTO password_reset_deliveries (user_id, sent_at) VALUES (?1, ?2)",
        params![user, now],
    )?;
    tx.commit()?;
    Ok(Some(token))
}

async fn request(
    State(db): State<Db>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Extension(proxies): Extension<TrustedProxies>,
    Extension(mailer): Extension<Mailer>,
    headers: HeaderMap,
    Json(c): Json<ResetRequest>,
) -> Result<StatusCode, ApiError> {
    let ip = proxies.resolve_client_ip(peer.ip(), &headers).await?.to_string();
    let now = now_ms();
    let db = db.lock().unwrap();
    login_limit::reserve_operation(&db, ip, "reset", now)?;
    if let Some(email) = auth::normalize_email(&c.email) {
        if let Some(token) = issue(&db, &email, now)? {
            tokio::task::spawn_blocking(move || mailer.send(email, token));
        }
    }
    Ok(StatusCode::NO_CONTENT)
}

fn reset_error() -> ApiError {
    bad("invalid or expired reset link")
}

fn reset_user(db: &Connection, token: &str, now: i64) -> rusqlite::Result<Option<i64>> {
    db.query_row(
        "SELECT user_id FROM password_resets WHERE token_hash = ?1 AND expires_at > ?2",
        params![hash_token(token), now],
        |r| r.get(0),
    )
    .optional()
}

fn finish(db: &Connection, token: &str, password_hash: &str, now: i64) -> Result<(), ApiError> {
    let tx = db.unchecked_transaction()?;
    let user = reset_user(&tx, token, now)?.ok_or_else(reset_error)?;
    tx.execute(
        "UPDATE users SET password = ?1 WHERE id = ?2",
        params![password_hash, user],
    )?;
    tx.execute("DELETE FROM password_resets WHERE user_id = ?1", [user])?;
    tx.execute("DELETE FROM sessions WHERE user_id = ?1", [user])?;
    tx.commit()?;
    Ok(())
}

async fn reset(
    State(db): State<Db>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Extension(proxies): Extension<TrustedProxies>,
    headers: HeaderMap,
    Json(c): Json<ResetPassword>,
) -> Result<StatusCode, ApiError> {
    let ip = proxies.resolve_client_ip(peer.ip(), &headers).await?.to_string();
    {
        let db = db.lock().unwrap();
        let now = now_ms();
        login_limit::reserve_operation(&db, ip, "reset-finish", now)?;
        if c.token.len() != 64
            || !c.token.bytes().all(|ch| ch.is_ascii_hexdigit())
            || reset_user(&db, &c.token, now)?.is_none()
        {
            return Err(reset_error());
        }
    }
    if !auth::valid_password(&c.password) {
        return Err(auth::password_error());
    }
    let hash = auth::prepare_password(c.password).await?;
    finish(&db.lock().unwrap(), &c.token, &hash, now_ms())?;
    Ok(StatusCode::NO_CONTENT)
}

pub fn routes(mailer: Option<Mailer>) -> Router<Db> {
    let enabled = mailer.is_some();
    let router = Router::new().route(
        "/api/auth/options",
        get(move || async move { Json(json!({ "passwordReset": enabled })) }),
    );
    if let Some(mailer) = mailer {
        router
            .route(
                "/api/password-reset/request",
                post(request).layer(Extension(mailer)),
            )
            .route("/api/password-reset/finish", post(reset))
    } else {
        router
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reset_tokens_are_hashed_expire_and_revoke_all_sessions_on_use() {
        let db = Connection::open_in_memory().unwrap();
        crate::migrate(&db).unwrap();
        db.execute("INSERT INTO users (id, name, password, created_at, email) VALUES (1, 'Test', 'old', 0, 'test@example.com')", []).unwrap();
        crate::open_session(&db, 1).unwrap();
        crate::open_session(&db, 1).unwrap();
        assert_eq!(issue(&db, "nonexistent@example.com", 10).unwrap(), None);
        let expired = issue(&db, "test@example.com", 10).unwrap().unwrap();
        assert_eq!(
            finish(&db, &expired, "new hash", 10 + RESET_TTL_MS)
                .unwrap_err()
                .0,
            StatusCode::BAD_REQUEST
        );
        let now = 10 + RESET_TTL_MS;
        let valid = issue(&db, "test@example.com", now).unwrap().unwrap();
        let other = issue(&db, "test@example.com", now + RECIPIENT_COOLDOWN_MS)
            .unwrap()
            .unwrap();
        assert_eq!(
            db.query_row(
                "SELECT count(*) FROM password_resets WHERE token_hash = ?1",
                [&valid],
                |r| r.get::<_, i64>(0)
            )
            .unwrap(),
            0
        );
        let now = now + RECIPIENT_COOLDOWN_MS + 1;
        finish(&db, &valid, "new hash", now).unwrap();
        assert!(finish(&db, &valid, "bad", now).is_err());
        assert!(finish(&db, &other, "bad", now).is_err());
        assert_eq!(
            db.query_row("SELECT password FROM users WHERE id = 1", [], |r| r
                .get::<_, String>(0))
                .unwrap(),
            "new hash"
        );
        assert_eq!(
            db.query_row("SELECT count(*) FROM sessions", [], |r| r.get::<_, i64>(0))
                .unwrap(),
            0
        );
    }

    #[test]
    fn recipient_limit_survives_token_use_and_ignores_address_case() {
        let db = Connection::open_in_memory().unwrap();
        crate::migrate(&db).unwrap();
        db.execute("INSERT INTO users (name, password, created_at, email) VALUES ('A', '', 0, 'a@example.com'), ('B', '', 0, 'b@example.com')", []).unwrap();
        let issue_for =
            |email, now| issue(&db, &auth::normalize_email(email).unwrap(), now).unwrap();
        let first = issue_for("a@example.com", 0).unwrap();
        finish(&db, &first, "new hash", 1).unwrap();
        assert!(issue_for("A@EXAMPLE.COM", 1).is_none());
        assert!(issue_for("b@example.com", 1).is_some());
        for attempt in 1..RECIPIENT_CAP {
            assert!(issue_for("a@example.com", RECIPIENT_COOLDOWN_MS * attempt).is_some());
        }
        assert!(issue_for("a@example.com", RECIPIENT_COOLDOWN_MS * RECIPIENT_CAP).is_none());
        assert!(issue_for("a@example.com", RECIPIENT_WINDOW_MS).is_some());
    }
}

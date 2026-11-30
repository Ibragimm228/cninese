use std::net::SocketAddr;

use argon2::{
    password_hash::{rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString},
    Argon2,
};
use axum::{
    extract::{ConnectInfo, State},
    http::{HeaderMap, StatusCode},
    routing::post,
    Extension, Json, Router,
};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::{
    bad,
    login_limit::{self, TrustedProxies},
    now_ms, open_session, random_token, ApiError, Db,
};

pub fn migrate(db: &Connection) -> rusqlite::Result<()> {
    let has_email: bool = db.query_row(
        "SELECT EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name = 'email')",
        [],
        |r| r.get(0),
    )?;
    if !has_email {
        db.pragma_update(None, "foreign_keys", false)?;
        let result = (|| {
            let tx = db.unchecked_transaction()?;
            tx.execute_batch(
                "CREATE TABLE users_new (
                   id INTEGER PRIMARY KEY,
                   name TEXT NOT NULL,
                   password TEXT NOT NULL,
                   created_at INTEGER NOT NULL,
                   email TEXT UNIQUE COLLATE NOCASE
                 );
                 INSERT INTO users_new (id, name, password, created_at) SELECT id, name, password, created_at FROM users;
                 DROP TABLE users;
                 ALTER TABLE users_new RENAME TO users;
                 CREATE UNIQUE INDEX users_legacy_name ON users(name COLLATE NOCASE) WHERE email IS NULL;",
            )?;
            tx.commit()
        })();
        db.pragma_update(None, "foreign_keys", true)?;
        result?;
    }
    let has_legacy_username: bool = db.query_row(
        "SELECT EXISTS (SELECT 1 FROM pragma_table_info('users') WHERE name = 'legacy_username')",
        [],
        |r| r.get(0),
    )?;
    if !has_legacy_username {
        db.execute("ALTER TABLE users ADD COLUMN legacy_username TEXT", [])?;
    }
    db.execute_batch(
        "CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
         CREATE INDEX IF NOT EXISTS sessions_created_at ON sessions(created_at);
         CREATE TABLE IF NOT EXISTS password_resets (
           token_hash TEXT PRIMARY KEY,
           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
           expires_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS password_resets_expiry ON password_resets(expires_at);
         CREATE TABLE IF NOT EXISTS password_reset_deliveries (
           user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
           sent_at INTEGER NOT NULL
         );
         CREATE INDEX IF NOT EXISTS password_reset_delivery_user ON password_reset_deliveries(user_id, sent_at);
         CREATE INDEX IF NOT EXISTS password_reset_delivery_expiry ON password_reset_deliveries(sent_at);",
    )
}

pub fn normalize_email(value: &str) -> Option<String> {
    let email = value.trim();
    if email.len() > 254 || !email.is_ascii() {
        return None;
    }
    let (user, domain) = email.split_once('@')?;
    if user.len() > 64
        || !domain.contains('.')
        || domain.ends_with('.')
        || email.parse::<lettre::Address>().is_err()
    {
        return None;
    }
    Some(email.to_ascii_lowercase())
}

pub fn valid_password(password: &str) -> bool {
    (8..=128).contains(&password.chars().count())
}

pub fn password_error() -> ApiError {
    bad("password must be 8 to 128 characters")
}

fn login_error() -> ApiError {
    ApiError(StatusCode::UNAUTHORIZED, "invalid credentials".into())
}

fn hash_password(password: &str) -> Result<String, ApiError> {
    let salt = SaltString::generate(&mut OsRng);
    Argon2::default()
        .hash_password(password.as_bytes(), &salt)
        .map(|hash| hash.to_string())
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "could not hash password".into(),
            )
        })
}

pub async fn prepare_password(password: String) -> Result<String, ApiError> {
    tokio::task::spawn_blocking(move || hash_password(&password))
        .await
        .map_err(|_| {
            ApiError(
                StatusCode::INTERNAL_SERVER_ERROR,
                "could not hash password".into(),
            )
        })?
}

async fn verify_password(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&hash).is_ok_and(|parsed| {
            Argon2::default()
                .verify_password(password.as_bytes(), &parsed)
                .is_ok()
        })
    })
    .await
    .unwrap_or(false)
}

#[derive(Clone)]
struct DummyHash(String);

#[derive(Deserialize)]
struct Credentials {
    email: String,
    password: String,
}

#[derive(Deserialize)]
struct Registration {
    #[serde(flatten)]
    credentials: Credentials,
    name: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LegacyCredentials {
    name: String,
    password: String,
    email: String,
    new_password: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct Session {
    token: String,
    name: String,
    account_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    legacy_username: Option<String>,
}

fn unique_email(error: rusqlite::Error) -> ApiError {
    if matches!(&error, rusqlite::Error::SqliteFailure(e, _) if e.extended_code == rusqlite::ffi::SQLITE_CONSTRAINT_UNIQUE)
    {
        return ApiError(StatusCode::CONFLICT, "this email is taken".into());
    }
    error.into()
}

async fn register(
    State(db): State<Db>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Extension(proxies): Extension<TrustedProxies>,
    headers: HeaderMap,
    Json(c): Json<Registration>,
) -> Result<Json<Session>, ApiError> {
    let ip = proxies.resolve_client_ip(peer.ip(), &headers).await?.to_string();
    login_limit::reserve_operation(&db.lock().unwrap(), ip, "register", now_ms())?;
    let name = c.name.as_deref().unwrap_or("Ученик").trim().to_owned();
    if !(1..=24).contains(&name.chars().count()) || name.chars().any(char::is_control) {
        return Err(bad("name must be 1 to 24 characters"));
    }
    let email = normalize_email(&c.credentials.email).ok_or_else(|| bad("invalid email"))?;
    if !valid_password(&c.credentials.password) {
        return Err(password_error());
    }
    let hash = prepare_password(c.credentials.password).await?;
    let db = db.lock().unwrap();
    let tx = db.unchecked_transaction()?;
    tx.execute(
        "INSERT INTO users (name, password, created_at, email) VALUES (?1, ?2, ?3, ?4)",
        params![name, hash, now_ms(), email],
    )
    .map_err(unique_email)?;
    let id = tx.last_insert_rowid();
    let token = open_session(&tx, id)?;
    tx.commit()?;
    Ok(Json(Session {
        token,
        name,
        account_id: id.to_string(),
        legacy_username: None,
    }))
}

type User = (i64, String, String);

fn find_user(db: &Connection, sql: &str, key: &str) -> rusqlite::Result<Option<User>> {
    db.query_row(sql, [key], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .optional()
}

async fn login(
    State(db): State<Db>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Extension(proxies): Extension<TrustedProxies>,
    Extension(dummy): Extension<DummyHash>,
    headers: HeaderMap,
    Json(c): Json<Credentials>,
) -> Result<Json<Session>, ApiError> {
    let email = normalize_email(&c.email).ok_or_else(login_error)?;
    if !valid_password(&c.password) {
        return Err(login_error());
    }
    let key = (proxies.resolve_client_ip(peer.ip(), &headers).await?.to_string(), email);
    let user = {
        let db = db.lock().unwrap();
        login_limit::reserve(&db, &key, now_ms())?;
        find_user(
            &db,
            "SELECT id, name, password FROM users WHERE email = ?1",
            &key.1,
        )?
    };
    let hash = user.as_ref().map(|(_, _, hash)| hash).unwrap_or(&dummy.0);
    if !verify_password(c.password, hash.clone()).await {
        return Err(login_error());
    }
    let (id, name, hash) = user.ok_or_else(login_error)?;
    let db = db.lock().unwrap();
    let legacy_username = db
        .query_row(
            "SELECT legacy_username FROM users WHERE id = ?1 AND password = ?2",
            params![id, hash],
            |r| r.get(0),
        )
        .optional()?
        .ok_or_else(login_error)?;
    login_limit::clear(&db, &key)?;
    Ok(Json(Session {
        token: open_session(&db, id)?,
        name,
        account_id: id.to_string(),
        legacy_username,
    }))
}

async fn upgrade_legacy(
    State(db): State<Db>,
    ConnectInfo(peer): ConnectInfo<SocketAddr>,
    Extension(proxies): Extension<TrustedProxies>,
    Extension(dummy): Extension<DummyHash>,
    headers: HeaderMap,
    Json(c): Json<LegacyCredentials>,
) -> Result<Json<Session>, ApiError> {
    let name = c.name.trim();
    if !(2..=24).contains(&name.chars().count()) || !(6..=128).contains(&c.password.len()) {
        return Err(login_error());
    }
    let email = normalize_email(&c.email).ok_or_else(|| bad("invalid email"))?;
    if !valid_password(&c.new_password) {
        return Err(password_error());
    }
    let key = (
        proxies.resolve_client_ip(peer.ip(), &headers).await?.to_string(),
        format!("legacy:{}", name.to_ascii_lowercase()),
    );
    let user = {
        let db = db.lock().unwrap();
        login_limit::reserve(&db, &key, now_ms())?;
        find_user(
            &db,
            "SELECT id, name, password FROM users WHERE email IS NULL AND name COLLATE NOCASE = ?1",
            name,
        )?
    };
    let hash = user.as_ref().map(|(_, _, hash)| hash).unwrap_or(&dummy.0);
    if !verify_password(c.password, hash.clone()).await {
        return Err(login_error());
    }
    let (id, name, old_hash) = user.ok_or_else(login_error)?;
    let hash = prepare_password(c.new_password).await?;
    let db = db.lock().unwrap();
    let tx = db.unchecked_transaction()?;
    let changed = tx.execute("UPDATE users SET email = ?1, password = ?2, legacy_username = name WHERE id = ?3 AND email IS NULL AND password = ?4", params![email, hash, id, old_hash])
        .map_err(unique_email)?;
    if changed == 0 {
        return Err(login_error());
    }
    tx.execute("DELETE FROM sessions WHERE user_id = ?1", [id])?;
    login_limit::clear(&tx, &key)?;
    let token = open_session(&tx, id)?;
    tx.commit()?;
    Ok(Json(Session {
        token,
        legacy_username: Some(name.clone()),
        name,
        account_id: id.to_string(),
    }))
}

pub fn routes() -> Router<Db> {
    let dummy = DummyHash(hash_password(&random_token()).expect("hash auth placeholder"));
    Router::new()
        .route("/api/register", post(register))
        .route("/api/login", post(login))
        .route("/api/upgrade-legacy", post(upgrade_legacy))
        .layer(Extension(dummy))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Mutex};

    fn peer() -> ConnectInfo<SocketAddr> {
        ConnectInfo("127.0.0.1:8787".parse().unwrap())
    }

    fn proxies() -> Extension<TrustedProxies> {
        Extension(TrustedProxies(vec![], None))
    }

    #[tokio::test]
    async fn registration_is_case_unique_and_ip_limited_and_login_is_generic() {
        let db = Connection::open_in_memory().unwrap();
        crate::migrate(&db).unwrap();
        login_limit::migrate(&db).unwrap();
        let db = Arc::new(Mutex::new(db));
        let register_as = |email: &str, password: &str| {
            register(
                State(db.clone()),
                peer(),
                proxies(),
                HeaderMap::new(),
                Json(Registration {
                    name: Some("Same display name".into()),
                    credentials: Credentials {
                        email: email.into(),
                        password: password.into(),
                    },
                }),
            )
        };
        assert_eq!(
            register_as("first@example.com", "short12")
                .await
                .unwrap_err()
                .0,
            StatusCode::BAD_REQUEST
        );
        assert!(register_as(" FIRST@Example.com ", "八八八八八八八八")
            .await
            .is_ok());
        assert_eq!(
            register_as("first@example.com", "password1")
                .await
                .unwrap_err()
                .0,
            StatusCode::CONFLICT
        );
        assert!(register_as("second@example.com", "password2").await.is_ok());
        assert_eq!(
            register_as("bad-address", "password3").await.unwrap_err().0,
            StatusCode::BAD_REQUEST
        );
        assert_eq!(
            register_as("third@example.com", "password3")
                .await
                .unwrap_err()
                .0,
            StatusCode::TOO_MANY_REQUESTS
        );
        let dummy = DummyHash(hash_password("not a real password").unwrap());
        let login_as = |email: &str, password: &str| {
            login(
                State(db.clone()),
                peer(),
                proxies(),
                Extension(dummy.clone()),
                HeaderMap::new(),
                Json(Credentials {
                    email: email.into(),
                    password: password.into(),
                }),
            )
        };
        let unknown = login_as("nobody@example.com", "wrongpass")
            .await
            .unwrap_err();
        let wrong_password = login_as("first@example.com", "wrongpass")
            .await
            .unwrap_err();
        assert_eq!((unknown.0, unknown.1), (wrong_password.0, wrong_password.1));
        let Json(session) = login_as("First@EXAMPLE.COM", "八八八八八八八八")
            .await
            .unwrap();
        assert!(serde_json::to_value(session)
            .unwrap()
            .get("legacyUsername")
            .is_none());
        assert!(matches!(
            login_as("First@EXAMPLE.COM", "short12").await,
            Err(ApiError(StatusCode::UNAUTHORIZED, _))
        ));
    }

    #[tokio::test]
    async fn legacy_upgrade_retains_user_and_progress_and_revokes_old_tokens() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, password TEXT NOT NULL, created_at INTEGER NOT NULL);
            CREATE TABLE progress (user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, state TEXT NOT NULL, xp INTEGER NOT NULL, streak INTEGER NOT NULL, updated_at INTEGER NOT NULL);
            CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at INTEGER NOT NULL);").unwrap();
        db.execute(
            "INSERT INTO users VALUES (7, 'Learner', ?1, 1)",
            [hash_password("legacy").unwrap()],
        )
        .unwrap();
        db.execute("INSERT INTO progress VALUES (7, '{}', 89, 2, 123)", [])
            .unwrap();
        let previous = open_session(&db, 7).unwrap();
        crate::migrate(&db).unwrap();
        crate::migrate(&db).unwrap();
        login_limit::migrate(&db).unwrap();
        let mut headers = HeaderMap::new();
        headers.insert(
            "authorization",
            format!("Bearer {previous}").parse().unwrap(),
        );
        assert_eq!(crate::user_of(&db, &headers).unwrap(), 7);
        let db = Arc::new(Mutex::new(db));
        let dummy = DummyHash(hash_password("not a real password").unwrap());
        let upgrade = |password: &str| {
            upgrade_legacy(
                State(db.clone()),
                peer(),
                proxies(),
                Extension(dummy.clone()),
                HeaderMap::new(),
                Json(LegacyCredentials {
                    name: "LEARNER".into(),
                    password: password.into(),
                    email: "Learner@Example.com".into(),
                    new_password: "long password".into(),
                }),
            )
        };
        assert_eq!(
            upgrade("badold").await.unwrap_err().0,
            StatusCode::UNAUTHORIZED
        );
        let Json(session) = upgrade("legacy").await.unwrap();
        assert_eq!(
            upgrade("legacy").await.unwrap_err().0,
            StatusCode::UNAUTHORIZED
        );
        let Json(login_session) = login(
            State(db.clone()),
            peer(),
            proxies(),
            Extension(dummy),
            HeaderMap::new(),
            Json(Credentials {
                email: "learner@example.com".into(),
                password: "long password".into(),
            }),
        )
        .await
        .unwrap();
        let login_json = serde_json::to_value(login_session).unwrap();
        assert_eq!(login_json["accountId"], "7");
        assert_eq!(login_json["legacyUsername"], "Learner");
        let db = db.lock().unwrap();
        headers.insert(
            "authorization",
            format!("Bearer {}", session.token).parse().unwrap(),
        );
        assert_eq!(crate::user_of(&db, &headers).unwrap(), 7);
        headers.insert(
            "authorization",
            format!("Bearer {previous}").parse().unwrap(),
        );
        assert!(crate::user_of(&db, &headers).is_err());
        assert_eq!(
            db.query_row("SELECT email FROM users WHERE id = 7", [], |r| r
                .get::<_, String>(0))
                .unwrap(),
            "learner@example.com"
        );
        assert_eq!(
            db.query_row("SELECT xp FROM progress WHERE user_id = 7", [], |r| r
                .get::<_, i64>(0))
                .unwrap(),
            89
        );
    }
}

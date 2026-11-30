# moli-server

Rust (axum + SQLite) server for accounts, progress sync, mock exam history and the weekly league.

```sh
cargo test
DATABASE_PATH=./moli.db PORT=8787 cargo run --release
```

Or `docker build -t moli-server . && docker run -p 8787:8787 -v moli:/data moli-server`.

The site talks to it only when built with `VITE_API_URL=https://your-server` (no trailing slash);
without that variable the app keeps progress in the browser as before.

The C++ pitch tracker lives in `native/pitch.cpp`; `native/build.sh` rebuilds `public/wasm/pitch.wasm`.

`POST /api/exam` records a client-scored mock exam (`{"level":3,"score":180}`).
`GET /api/exam` returns the signed-in user's latest 100 results, newest first.
Both require a bearer token. Levels 1 and 2 accept 0–200; levels 3–6 accept 0–300.
Login accepts an email and a password (8–128 characters). It limits attempts by
client IP and email; a successful login clears that pair's counter. Registration
is limited separately by client IP. Sessions expire after 30 days;
`POST /api/logout-all` revokes every session for the authenticated account.
By default the server uses the TCP peer IP and ignores
`X-Forwarded-For`. Behind a reverse proxy, set `TRUSTED_PROXY` to the proxy's
IP (or a comma-separated list of proxy IPs), or set `TRUSTED_PROXY_HOST` to a
trusted service name on a private network. Each trusted proxy must append its
peer IP to `X-Forwarded-For` or overwrite the header with the verified client IP.
The server reads the chain from right to left and uses the first untrusted IP.

See [deploy/README.md](../deploy/README.md) for supported browser origins,
legacy account upgrades, and optional SMTP password resets.

## Motivation API

All three endpoints require a bearer token:

- `GET /api/quests?offset=180` reads today's verified snapshot progress. `offset` is minutes east of UTC.
- `POST /api/chest/claim` with `{"day":"YYYY-MM-DD","offset":180}` checks the server-derived date, at least 30 XP and a course lesson on that date. The server awards 40 crystals in one transaction, once per user and date. The server validates submitted progress for shape and plausibility; learning takes place on the client and does not have server-verified answers.
- `GET /api/league/weekly?offset=180` returns the current Monday-based local week, tier, movement and standings (top 50 and the caller's actual rank). Progress uploads use the same `offset` (minutes east of UTC, defaults to 0). The server derives the local date from its clock and uses only elapsed days in that week to compute the score. The top five of a tier move up and the bottom three move down (promotion wins if the groups overlap); inactive weeks do not count. A learner's tier is locked when their first score for the week is recorded.

## Deploy on Fly.io (optional)

Run these steps yourself from `server/`. Choose a globally unique app name and use it for `<app>` below. Install and authenticate the Fly CLI before starting.

```sh
fly apps create <app>
fly volumes create moli_data --app <app> --region ams --size 1
fly deploy --app <app> --config fly.toml --ha=false
curl --fail https://<app>.fly.dev/api/health
```

Keep **one Machine** mounted to the SQLite volume; do not horizontally scale this configuration. Back up the volume/database before upgrades. For the frontend set `VITE_API_URL=https://<app>.fly.dev` and rebuild it. Do not set `TRUSTED_PROXY` without independently verifying the relevant proxy addresses and forwarding behavior.

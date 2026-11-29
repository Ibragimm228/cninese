# Deploy the Mòlì API

1. On a Docker host with Compose v2, point the DNS record for `api.chinesee.mom` at the host and allow inbound TCP 80/443 (UDP 443 is optional for HTTP/3). Caddy provisions and renews HTTPS automatically. Only Caddy publishes ports.
2. From `deploy/`, run `docker compose up -d --build`, then `curl --fail https://api.chinesee.mom/api/health`. SQLite lives at `/data/moli.db` in the `sqlite` volume. Run one server instance and back up the database before upgrades. Do not delete the volume when taking the stack down.
3. Build the frontend with `VITE_API_URL=https://api.chinesee.mom`. Browser CORS accepts only `https://chinesee.mom`, `https://www.chinesee.mom`, and HTTPS hosts under `*.vercel.app`. The backend trusts forwarded client IPs only from Caddy's fixed Compose address. If you change the Compose subnet, update both Caddy's address and `TRUSTED_PROXY`.

Existing username accounts keep their progress and can choose **«Раньше входили по имени?»** in Profile to set an email and an 8-character-or-longer password. Sessions expire after 30 days. Use **«Выйти на всех устройствах»** in Profile to revoke all sessions.

### Optional password reset

Supply **all five** environment variables via your host's secret management or an untracked, restricted `--env-file` (never commit SMTP credentials): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, and `SMTP_FROM`. Port 465 uses implicit TLS; other ports require STARTTLS (normally 587). Use a sender address authorized by your SMTP provider. If any variable is missing, the reset endpoints and Profile link are disabled.

Reset links go to `https://chinesee.mom/reset-password`, expire after 30 minutes, and can be used once. A successful reset revokes all sessions. SMTP must be reachable from the server; test mail delivery before announcing the feature.

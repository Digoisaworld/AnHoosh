# AnHoosh — Standalone

AnHoosh is being extracted into an independently deployable application. The original AnPardaz repository is treated as a read-only source and is not a submodule or runtime dependency.

## Repository layout

- `apps/web`: independent responsive web application (React + Vite).
- `apps/mobile`: independent mobile-first web app with an installable PWA shell; this is not yet a native Android/iOS binary.
- `services/hoosh`: independent Fastify API and background workers.
- `databases/hoosh`: Hoosh database initialization scripts.
- `infrastructure/nginx`: standalone web/API reverse proxy.
- `docker-compose.yml`: isolated local deployment stack plus an optional production Caddy HTTPS gateway.

## Current extraction status

- UI, API, worker and database baseline copied into this repository.
- Both web entrypoints and Vite configurations are standalone; Figma Make runtime files are not required.
- API package namespace changed to `@anhoosh/hoosh-service`.
- Frontend API base is `VITE_HOOSH_API_URL` (defaults to `/api`).
- Frontend uses a short-lived guest token for public chat and a separate Google-authenticated token for account features.
- Google OAuth authorization-code flow, one-time code exchange, Ed25519 JWT issuance and backend media authorization are implemented; credentials and signing keys still need to be supplied through environment variables.
- Production deployment is intentionally blocked until standalone identity keys and internal service token are configured.
- Media jobs currently store output bytes in PostgreSQL; object storage is a later hardening task.
- Mobile web app now includes a web manifest, install metadata, app icons and a conservative service worker. API requests are never cached; offline mode only provides the app shell, not AI functionality.

## Requirements

- Node.js 24+
- pnpm 11.24+
- Docker Engine + Docker Compose (for container deployment)

## Build

```bash
pnpm install --no-frozen-lockfile
pnpm --filter @anhoosh/web build
pnpm --filter @anhoosh/mobile build
pnpm --filter @anhoosh/hoosh-service build
```

## Mobile PWA

Build the installable mobile web app with `pnpm --filter @anhoosh/mobile build`. Publish the resulting `apps/mobile/dist` directory on an HTTPS origin. Open that origin in Android Chrome and choose **Install app** / **Add to Home screen**. The service worker caches only the shell and static assets; it deliberately does not cache authenticated API responses, tokens, chats, or generated media. This PWA is not an APK/IPA; native packaging with Capacitor remains a later release step.

The mobile app currently shares the independent AnHoosh API. Before enabling Google sign-in on a separately hosted mobile origin, configure the OAuth callback return-origin policy for that origin; do not weaken OAuth state validation or accept arbitrary redirect URLs.

## Production deployment

1. Provision a separate VPS for AnHoosh. Do not reuse the AnPardaz production database, Docker network, or `.env`.
2. Install Docker Engine with the Compose plugin and Git on the VPS. Caddy runs as an isolated production-profile container. Allow inbound TCP 80/443; keep PostgreSQL private.
3. Clone this repository and run `node scripts/bootstrap-production.mjs`. It generates independent Ed25519 signing keys and strong random secrets, asks for the domain, certificate contact email, and Google OAuth credentials, and writes `.env` with mode `0600`.
4. In Google Cloud Console, register the exact redirect URI printed by the bootstrap script. Configure the OAuth consent screen and authorized domain.
5. The bootstrap script writes `ANHOOSH_DOMAIN` and `ACME_EMAIL`; the production Compose profile starts the bundled Caddy container, which obtains TLS certificates and proxies HTTPS to the loopback-only web port.
6. Run `./scripts/deploy.sh`. The script validates Compose, takes a database backup before an update, builds the containers, and checks `/healthz`.
7. Review logs and test Google sign-in. To activate text chat with one provider, run `node scripts/enable-chat-worker.mjs`; it stores the selected API key and exact model ID in `.env` (mode `0600`) and starts only the chat worker. The media worker remains off until Gemini media models and their allowed capabilities are configured in the admin provider settings.

### Operations

- Backup: `./scripts/backup-db.sh` (daily backups are recommended; keep encrypted off-host copies).
- Deploy/update: `./scripts/deploy.sh`.
- Logs: `docker compose logs -f --tail=200 web hoosh-api hoosh-worker hoosh-media-worker`.
- Do not expose PostgreSQL to the public network. `.env` is excluded from Git and must remain private.
- For recovery, stop the stack, create a fresh database volume, and restore a verified backup with `gzip -dc backups/<backup>.sql.gz | docker compose exec -T db psql -U anhoosh -d anhoosh`.

## Local deployment

1. Copy `.env.example` to `.env`.
2. Set strong unique values for `POSTGRES_PASSWORD` and `HOOSH_INTERNAL_TOKEN`.
3. Create a Google OAuth 2.0 Web application and add the exact redirect URI from `GOOGLE_REDIRECT_URI` to its authorized redirect URIs.
4. Generate an Ed25519 key pair. Set the DER-encoded PKCS8 private key in `IDENTITY_PRIVATE_KEY_B64` and DER-encoded SPKI public key in `IDENTITY_PUBLIC_KEY_B64`, both base64-encoded.
5. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OAUTH_STATE_SECRET` (at least 32 random characters), and `HOOSH_INTERNAL_TOKEN` (at least 32 random characters). For HTTPS production, set `OAUTH_COOKIE_SECURE=true`.
6. Run `docker compose up --build`.

The API refuses production startup without the identity verification key and internal service token. This is deliberate; do not disable this guard or commit credentials.

## Access policy target

- Public chat: available without account.
- Image/video/music generation: requires Google sign-in.
- Authorization must be checked in API routes, not only in the browser UI.

Public chat uses short-lived guest identities. Media generation and media retrieval reject guest identities in the API and require a Google-authenticated account. The frontend repeats the check for usability, but the backend is authoritative.

## Remaining production gates

A successful CI build is not a live deployment. The following external inputs/actions are still required: make this repository private if that is the intended access policy; choose and point the independent domain's DNS to a dedicated VPS; create Google OAuth web credentials for that domain; enter secrets only in the bootstrap prompt on that VPS; deploy and verify HTTPS/OAuth; and add a real AI provider key/model before turning on chat. Media generation remains disabled until its model/capability policy is configured and tested. The original `Digoisaworld/Anpardaz-platform` repository and its production VPS must remain untouched.

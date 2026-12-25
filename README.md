# AnHoosh — Standalone

AnHoosh is being extracted into an independently deployable application. The original AnPardaz repository is treated as a read-only source and is not a submodule or runtime dependency.

## Repository layout

- `apps/web`: independent responsive web application (React + Vite).
- `apps/mobile`: independent mobile-first web shell (React + Vite), prepared for PWA/Capacitor work; this is not yet a native Android/iOS binary.
- `services/hoosh`: independent Fastify API and background workers.
- `databases/hoosh`: Hoosh database initialization scripts.
- `infrastructure/nginx`: standalone web/API reverse proxy.
- `docker-compose.yml`: isolated local deployment stack.

## Current extraction status

- UI, API, worker and database baseline copied into this repository.
- Both web entrypoints and Vite configurations are standalone; Figma Make runtime files are not required.
- API package namespace changed to `@anhoosh/hoosh-service`.
- Frontend API base is `VITE_HOOSH_API_URL` (defaults to `/api`).
- Frontend uses a short-lived guest token for public chat and a separate Google-authenticated token for account features.
- Google OAuth authorization-code flow, one-time code exchange, Ed25519 JWT issuance and backend media authorization are implemented; credentials and signing keys still need to be supplied through environment variables.
- Production deployment is intentionally blocked until standalone identity keys and internal service token are configured.
- Media jobs currently store output bytes in PostgreSQL; object storage is a later hardening task.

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

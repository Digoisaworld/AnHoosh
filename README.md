# AnHoosh — Standalone

AnHoosh is being extracted into an independently deployable application. The original AnPardaz repository is treated as a read-only source and is not a submodule or runtime dependency.

## Repository layout

- `apps/web`: independent responsive web application (React + Vite).
- `apps/mobile`: preserved mobile UI source from the original product; it is not yet a native Android/iOS application and is not part of the current build.
- `services/hoosh`: independent Fastify API and background workers.
- `databases/hoosh`: Hoosh database initialization scripts.
- `infrastructure/nginx`: standalone web/API reverse proxy.
- `docker-compose.yml`: isolated local deployment stack.

## Current extraction status

- UI, API, worker and database baseline copied into this repository.
- Web entrypoint and Vite configuration replaced with standalone configuration; Figma Make runtime files are no longer required for the web build.
- API package namespace changed to `@anhoosh/hoosh-service`.
- Frontend API base is `VITE_HOOSH_API_URL` (defaults to `/api`).
- Frontend token key is `anhoosh:accessToken`; standalone Google OAuth/token issuance is not implemented yet.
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
pnpm --filter @anhoosh/hoosh-service build
```

## Local deployment

1. Copy `.env.example` to `.env`.
2. Set strong unique values for `POSTGRES_PASSWORD` and `HOOSH_INTERNAL_TOKEN`.
3. Configure `IDENTITY_PUBLIC_KEY_B64` after the standalone Google OAuth/token service is implemented.
4. Run `docker compose up --build`.

The API refuses production startup without the identity verification key and internal service token. This is deliberate; do not disable this guard or commit credentials.

## Access policy target

- Public chat: available without account.
- Image/video/music generation: requires Google sign-in.
- Authorization must be checked in API routes, not only in the browser UI.

This policy is a target for the next identity and authorization phase; it is not yet implemented in this extraction baseline.

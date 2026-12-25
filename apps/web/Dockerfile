FROM node:24-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY services/hoosh/package.json services/hoosh/package.json
RUN pnpm install --no-frozen-lockfile --ignore-scripts
COPY apps/web apps/web
RUN pnpm --filter @anhoosh/web build

FROM nginx:1.27-alpine
COPY infrastructure/nginx/anhoosh.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/healthz || exit 1

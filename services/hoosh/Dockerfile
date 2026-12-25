FROM node:24-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY services/hoosh/package.json services/hoosh/package.json
COPY services/hoosh/tsconfig.json services/hoosh/tsconfig.json
RUN pnpm install --no-frozen-lockfile --ignore-scripts --filter @anhoosh/hoosh-service...
COPY services/hoosh/src services/hoosh/src
RUN pnpm --filter @anhoosh/hoosh-service build
RUN pnpm --filter @anhoosh/hoosh-service deploy --prod --legacy /out

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /out ./
USER node
EXPOSE 4008
CMD ["node","dist/main.js"]

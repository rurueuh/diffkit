FROM node:24.22.2-bookworm-slim AS build
ENV HUSKY=0 CI=1
RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable
WORKDIR /src
COPY . .
RUN git init -q
RUN cp docker/entry-selfhost.ts apps/dashboard/src/entry-selfhost.ts \
 && sed -i 's|main: "./src/entry-worker.ts"|main: "./src/entry-selfhost.ts"|' apps/dashboard/void.config.ts \
 && grep -q 'main: "./src/entry-selfhost.ts"' apps/dashboard/void.config.ts
RUN pnpm install --frozen-lockfile
RUN node docker/worker-config.mjs apps/dashboard/void.config.ts > worker.json
RUN cd apps/dashboard \
 && NODE_OPTIONS=--max-old-space-size=4096 pnpm exec vite build \
 && grep -q 'scheduled(' dist/server/index.js \
 && find dist -name '*.map' -delete

FROM node:24.22.2-bookworm-slim AS deps
ENV CI=1
RUN corepack enable
WORKDIR /app
COPY docker/package.json docker/pnpm-lock.yaml ./
RUN pnpm install --prod --frozen-lockfile

FROM node:24.22.2-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && mkdir /data \
 && chown node:node /data
ENV NODE_ENV=production APP_DIR=/app DATA_DIR=/data PORT=3000
WORKDIR /app
COPY --from=deps /app/node_modules node_modules
COPY --from=build /src/apps/dashboard/dist/server server
COPY --from=build /src/apps/dashboard/dist/client client
COPY --from=build /src/apps/dashboard/db/migrations migrations
COPY --from=build /src/worker.json worker.json
COPY docker/package.json docker/server.mjs ./
USER node
VOLUME /data
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "server.mjs"]

# syntax=docker/dockerfile:1

FROM node:24-trixie-slim AS manifests
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json

FROM manifests AS build
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=false \
    pnpm install --frozen-lockfile --ignore-scripts --filter @dionysos/api...
COPY tsconfig.base.json ./
COPY apps/api apps/api
RUN pnpm --filter @dionysos/api db:generate && pnpm --filter @dionysos/api build

FROM build AS prod-deps
RUN pnpm --filter @dionysos/api deploy --prod --no-optional --legacy --ignore-scripts /out

FROM manifests AS migrate-deps
RUN node -e 'const fs = require("fs"); \
    for (const [file, keep] of [["package.json"], ["apps/api/package.json", "prisma"]]) { \
      const pkg = JSON.parse(fs.readFileSync(file)); \
      pkg.devDependencies = keep ? { [keep]: pkg.devDependencies[keep] } : {}; \
      delete pkg.dependencies; \
      delete pkg.scripts; \
      fs.writeFileSync(file, JSON.stringify(pkg)); \
    }'
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=false \
    pnpm install --no-frozen-lockfile --prefer-offline --ignore-scripts --filter @dionysos/api
RUN cd apps/api && node_modules/.bin/prisma --version

FROM node:24-trixie-slim AS migrate
ENV NODE_ENV=production
WORKDIR /app/apps/api
COPY --from=migrate-deps /app/node_modules /app/node_modules
COPY --from=migrate-deps /app/apps/api/node_modules ./node_modules
COPY apps/api/package.json apps/api/prisma.config.ts ./
COPY apps/api/prisma ./prisma
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM node:24-trixie-slim AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /out/node_modules ./node_modules
COPY --from=prod-deps /out/package.json ./
COPY --from=build /app/apps/api/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

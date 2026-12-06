# syntax=docker/dockerfile:1

FROM node:24-trixie-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store \
    --mount=type=secret,id=npmrc,target=/root/.npmrc,required=false \
    pnpm install --frozen-lockfile --ignore-scripts --filter @dionysos/api...
COPY tsconfig.base.json ./
COPY apps/api apps/api
RUN pnpm --filter @dionysos/api db:generate && pnpm --filter @dionysos/api build

FROM build AS migrate
ENV NODE_ENV=production
WORKDIR /app/apps/api
USER node
CMD ["node_modules/.bin/prisma", "migrate", "deploy"]

FROM build AS prod-deps
RUN pnpm --filter @dionysos/api deploy --prod --legacy --ignore-scripts /out

FROM node:24-trixie-slim AS api
WORKDIR /app
ENV NODE_ENV=production
COPY --from=prod-deps /out/node_modules ./node_modules
COPY --from=prod-deps /out/package.json ./
COPY --from=build /app/apps/api/dist ./dist
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]

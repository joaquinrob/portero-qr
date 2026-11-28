# Imagen de la API. Se construye desde la raíz del repo:
#   docker build -f apps/api/Dockerfile -t portero-api .

FROM node:22-alpine AS base
RUN corepack enable && apk add --no-cache openssl
WORKDIR /repo

# ── Dependencias (capa cacheable) ──
FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/
COPY apps/api/prisma apps/api/prisma
RUN pnpm install --frozen-lockfile --filter api...

# ── Build ──
FROM deps AS build
COPY apps/api apps/api
RUN pnpm --filter api build \
 && pnpm --filter api deploy --prod --legacy /out \
 && cp -r apps/api/dist /out/dist \
 && cd /out && npx prisma generate

# ── Runtime ──
FROM node:22-alpine
RUN apk add --no-cache openssl && addgroup -S app && adduser -S app -G app
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=app:app /out ./
USER app
EXPOSE 4000
# Aplica migraciones pendientes y arranca
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]

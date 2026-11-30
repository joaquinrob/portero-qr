# Imagen de la web (Next.js standalone). Se construye desde la raíz del repo:
#   docker build -f apps/web/Dockerfile -t portero-web .

FROM node:22-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter web...

FROM deps AS build
COPY apps/web apps/web
ENV NEXT_TELEMETRY_DISABLED=1 NEXT_STANDALONE=1
# Se fijan al construir (Next los inlinea). Con Caddy (VPS) van vacíos: mismo dominio para /api y /socket.io.
# En Render, NEXT_PUBLIC_API_URL es la URL de la API (render.yaml las pasa como build args).
ARG NEXT_PUBLIC_API_URL=""
ARG API_INTERNAL_URL="http://localhost:4000"
ARG NEXT_PUBLIC_MQTT_WS_URL=""
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL \
    API_INTERNAL_URL=$API_INTERNAL_URL \
    NEXT_PUBLIC_MQTT_WS_URL=$NEXT_PUBLIC_MQTT_WS_URL
RUN pnpm --filter web build

FROM node:22-alpine
RUN addgroup -S app && adduser -S app -G app
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=app:app /repo/apps/web/.next/standalone ./
COPY --from=build --chown=app:app /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=app:app /repo/apps/web/public ./apps/web/public
USER app
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

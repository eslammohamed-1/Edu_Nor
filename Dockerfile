# syntax=docker/dockerfile:1
# Unified EduNor container for Google Cloud Run (Vue SPA + Fastify API + Prisma)

FROM node:22-slim AS app-build
WORKDIR /repo

COPY app/package*.json ./app/
RUN npm ci --prefix app

COPY app ./app
COPY data ./data
COPY scripts ./scripts

ARG VITE_BASE_PATH=/
ARG VITE_API_BASE_URL=same-origin
ENV VITE_BASE_PATH=${VITE_BASE_PATH}
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}

RUN npm run build --prefix app

FROM node:22-slim AS server-build
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl ca-certificates python3 make g++ \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

COPY server/package*.json ./server/
RUN npm ci --prefix server

COPY server ./server
COPY app/src/fixtures/demo-catalog/generated ./app/src/fixtures/demo-catalog/generated
COPY data ./data

ENV DATABASE_URL=postgresql://edunor:edunor@localhost:5432/edunor
RUN npm run build --prefix server

FROM node:22-slim AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /repo

ENV NODE_ENV=production
ENV PORT=8080
ENV SERVE_STATIC_DIR=/repo/app/dist
# Cloud Run puts exactly one trusted proxy in front of the container (use 2 behind a load balancer)
ENV TRUST_PROXY_HOPS=1

COPY --from=server-build /repo/server/node_modules ./server/node_modules
COPY --from=server-build /repo/server/package*.json ./server/
COPY --from=server-build /repo/server/dist ./server/dist
COPY --from=server-build /repo/server/prisma ./server/prisma
COPY --from=server-build /repo/server/src ./server/src
COPY --from=app-build /repo/app/dist ./app/dist
COPY --from=server-build /repo/app/src/fixtures/demo-catalog/generated ./app/src/fixtures/demo-catalog/generated
COPY --from=server-build /repo/data ./data

WORKDIR /repo/server
EXPOSE 8080

CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_ON_START\" = \"true\" ]; then npm run db:seed; fi && node dist/index.js"]

# EduNor — Local Development (MVP)

Run EduNor locally with a real API, PostgreSQL, and Vue frontend. This guide covers the **native dev** path (hot reload) and the **Docker staging** path (full stack in containers).

---

## Prerequisites

- **Node.js** ≥ 20.10
- **npm**
- **Docker** (for Postgres + MinIO via `npm run db:up`, or full staging stack)

---

## Environment setup (first time)

```bash
# From repo root
cp server/.env.example server/.env
cp app/.env.example app/.env.local
```

### Required: `app/.env.local`

```env
VITE_API_BASE_URL=http://localhost:3001
```

Without this, the frontend cannot reach the API. Do **not** enable `VITE_ENABLE_MOCK_AUTH` for real local MVP testing.

### Recommended: `server/.env`

The example file includes local MVP defaults:

- `ENABLE_API_DOCS=true` — Swagger at `/documentation`
- `SKIP_BREACH_CHECK=1` — no external HIBP call during register
- `CORS_ORIGINS` — includes both `:5173` (Vite) and `:8080` (Docker app)
- `APP_PUBLIC_URL=http://localhost:5173`

---

## Data modes

The frontend runs in one of two data modes, determined at build/dev time by `VITE_API_BASE_URL`:

### API mode

Used when `VITE_API_BASE_URL` is set (e.g. `http://localhost:3001` in `app/.env.local`).

- The app calls the Fastify backend for auth, admin, and learning flows that support the API.
- **Required for real local MVP testing** and any production-like validation.
- No demo banner is shown.

### Demo mode

Used when `VITE_API_BASE_URL` is missing or empty.

- The app may use fixtures and `localStorage` for demo behavior.
- A banner is shown at the top of the app:

  **«وضع تجريبي — البيانات محلية ولن يتم حفظها على الخادم»**

- Do **not** use demo mode to validate production behavior, admin persistence, or student progress accuracy.

Implementation: `app/src/lib/dataMode.ts` (`getDataMode()`, `isApiMode()`, `isDemoMode()`).

---

## Path A — Native local MVP (recommended for development)

### 1. Prepare dependencies (one command)

```bash
chmod +x scripts/local-dev.sh   # first time only
npm run local:dev
```

This runs:

- `npm run db:up` — Postgres `:5432`, MinIO `:9000` / `:9001`
- `npm run db:migrate --prefix server`
- `npm run db:seed --prefix server`

Or run steps manually:

```bash
npm run db:up
npm run db:migrate --prefix server
npm run db:seed --prefix server
```

### 2. Start servers (two terminals)

**Terminal 1 — API:**

```bash
npm run dev:server
```

**Terminal 2 — Frontend:**

```bash
npm run dev:app
```

### URLs (native)

| Service | URL |
|---------|-----|
| Frontend | http://localhost:5173 |
| API | http://localhost:3001 |
| Health | http://localhost:3001/health |
| Ready (DB check) | http://localhost:3001/ready |
| Swagger | http://localhost:3001/documentation |

### Default super admin (after seed)

| Field | Value |
|-------|-------|
| Email | `superadmin@edunor.local` |
| Password | `EduNorSuper2026!` (or `SUPER_ADMIN_PASSWORD` in `server/.env`) |

---

## Path B — Docker staging (full stack)

```bash
docker compose -f docker-compose.staging.yml up --build -d
```

### URLs (staging)

| Service | URL |
|---------|-----|
| Frontend (nginx) | http://localhost:8080 |
| API | http://localhost:3001 |
| Postgres | localhost:5432 |
| MinIO API | http://localhost:9000 |
| MinIO console | http://localhost:9001 |

The staging server container runs migrations and seed on start (`SEED_ON_START=true` by default).

Ensure `server/.env` CORS includes `http://localhost:8080` (already in `.env.example`).

---

## Smoke checks

With the API running:

```bash
curl http://localhost:3001/health
curl http://localhost:3001/ready
curl http://localhost:3001/api/v1/catalog
```

Expected:

- `/health` → `{"status":"ok",...}`
- `/ready` → `{"status":"ready","db":"ok"}`
- `/catalog` → JSON with catalog data

---

## Verify frontend ↔ API connection

1. Open http://localhost:5173
2. Open browser DevTools → Network
3. Register or log in — you should see requests to `http://localhost:3001/api/v1/auth/...`
4. Log in as super admin → navigate to `/admin`

---

## Troubleshooting

### Postgres not reachable at `localhost:5432`

```
Error: P1001: Can't reach database server at localhost:5432
```

- Start Docker: `npm run db:up`
- Check containers: `docker compose -f server/docker-compose.yml ps`
- Wait a few seconds, then retry migrate/seed

### Missing `app/.env.local`

- Copy: `cp app/.env.example app/.env.local`
- Must include `VITE_API_BASE_URL=http://localhost:3001`
- Restart Vite after creating the file

### CORS errors (browser console)

- Native dev: frontend must be `http://localhost:5173` or `http://127.0.0.1:5173`
- Docker app: frontend is `http://localhost:8080`
- Add missing origin to `CORS_ORIGINS` in `server/.env` and restart API

### Swagger not showing

- Set `ENABLE_API_DOCS=true` in `server/.env`
- Restart API
- Open http://localhost:3001/documentation

### Email (forgot password / verify email) not sent

- Requires `RESEND_API_KEY` in `server/.env`
- Without it, API endpoints exist but no mail is delivered

### File uploads / S3 errors

- Start MinIO: included in `npm run db:up`
- Set `S3_*` vars in `server/.env` (see `.env.example`)
- MinIO console: http://localhost:9001 (user `minio`, password `minio12345`)

### Frontend build fails

```bash
cd app && npm run build
```

Fix any TypeScript errors before deploying locally.

---

## Useful commands

| Command | Description |
|---------|-------------|
| `npm run local:dev` | Start DB, migrate, seed |
| `npm run dev:server` | Fastify API (watch mode) |
| `npm run dev:app` | Vite frontend |
| `npm run db:down` | Stop Postgres + MinIO |
| `npm run db:studio` | Prisma Studio GUI |
| `cd server && npm test` | API unit tests |
| `cd app && npm test` | Frontend unit tests |
| `cd app && npm run build` | Production build + typecheck |

---

## What this guide does not cover

- GitHub Pages deployment
- Production hosting
- Admin localStorage → API migration (PR 2)
- OpenAPI export CI (PR 3)

See `docs/Local_Stabilization_Report.md` for the full stabilization plan.

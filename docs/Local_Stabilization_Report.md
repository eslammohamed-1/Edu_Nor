# EduNor — Local Stabilization Report

**Date:** July 8, 2026  
**Scope:** Run the repo as a production-like MVP locally (Vue + Fastify + PostgreSQL + Docker).  
**Out of scope:** GitHub Pages, external hosting, UI redesign, AI features.

---

## Quick start (recommended paths)

### Path A — Full stack via Docker Compose (simplest)

```bash
# From repo root
docker compose -f docker-compose.staging.yml up --build -d

# Frontend: http://localhost:8080
# API:      http://localhost:3001
# Postgres: localhost:5432
# MinIO:    http://localhost:9000 (console :9001)
```

Server container runs `prisma migrate deploy` + seed (`SEED_ON_START=true` by default) on boot.

### Path B — Native dev (Vite hot reload + API on host)

```bash
# 1. Start Postgres (+ optional MinIO)
npm run db:up                    # server/docker-compose.yml → postgres:5432, minio:9000/9001

# 2. Backend
cd server
cp .env.example .env             # if missing
npm install
npm run db:migrate:dev           # or: npm run db:migrate after first dev migration
npm run db:seed
npm run dev                      # http://localhost:3001

# 3. Frontend (separate terminal)
cd app
cp .env.example .env.local
npm install
npm run dev                      # http://localhost:5173
```

**Critical:** `app/.env.local` must set `VITE_API_BASE_URL=http://localhost:3001`.  
**On this machine:** `server/.env` exists; `app/.env.local` is **missing** (frontend will not talk to API).

---

## 1. Local startup

### 1.1 Frontend commands

| Command | Where | What it does |
|---------|-------|--------------|
| `npm run dev` | repo root | Delegates to `app` → Vite dev server |
| `npm run dev:app` | repo root | Same as above |
| `npm run dev` | `app/` | Vite dev server (default **port 5173**) |
| `npm run build` | `app/` | `generate:questions-index` + `vue-tsc -b` + `vite build` |
| `npm run preview` | repo root / `app/` | Preview production build |
| `npm run build:catalog` | repo root | Regenerate catalog fixtures from CSV |
| `npm test` | `app/` | Vitest unit tests |

### 1.2 Backend commands

| Command | Where | What it does |
|---------|-------|--------------|
| `npm run dev:server` | repo root | `tsx watch src/index.ts` in `server/` |
| `npm run dev` | `server/` | Fastify watch mode |
| `npm run build` | `server/` | `prisma generate` + `tsc` |
| `npm run start` | `server/` | `node dist/index.js` (production) |
| `npm run db:migrate` | `server/` | `prisma migrate deploy` |
| `npm run db:migrate:dev` | `server/` | `prisma migrate dev` (local dev) |
| `npm run db:seed` | `server/` | Seed permissions, super_admin, catalog, quizzes |
| `npm run db:studio` | `server/` | Prisma Studio GUI |
| `npm run docs:export` | `server/` | Fetch live OpenAPI JSON → `server/openapi.json` |
| `npm run gen:api` | `server/` | Generate `app/src/types/api.ts` from openapi.json |
| `npm test` | `server/` | Vitest API route tests |

### 1.3 PostgreSQL / Docker commands

| Command | Where | What it does |
|---------|-------|--------------|
| `npm run db:up` | repo root | `docker compose -f server/docker-compose.yml up -d` |
| `npm run db:down` | repo root | Stop Postgres + MinIO only |
| `npm run compose:staging` | repo root | Full stack: app + server + postgres + minio |
| `npm run compose:staging:down` | repo root | Tear down staging stack |
| `docker compose up -d` | `server/` | Same as `db:up` |

**Docker available on this machine:** yes (Docker 29.4.2).

### 1.4 `docker-compose.staging.yml` services

| Service | Included? | Host port | Container port | Notes |
|---------|-----------|-----------|----------------|-------|
| **postgres** | ✅ | `5432` (configurable via `POSTGRES_PORT`) | 5432 | Postgres 16 Alpine, healthcheck |
| **minio** | ✅ | `9000`, `9001` | 9000, 9001 | S3-compatible storage |
| **server** | ✅ | `3001` (`SERVER_PORT`) | 3001 | Builds `Dockerfile.server`; migrate + seed on start |
| **app** | ✅ | `8080` (`APP_PORT`) | 80 | Nginx serving built Vue app (`Dockerfile.app`) |

**Yes — all four are included.**

`server/docker-compose.yml` is **DB + MinIO only** (no app/server containers).

### 1.5 Port summary

| Service | Native dev | Docker staging |
|---------|------------|----------------|
| Vue (Vite) | **5173** | — |
| Vue (nginx) | — | **8080** → container :80 |
| Fastify API | **3001** | **3001** |
| PostgreSQL | **5432** | **5432** |
| MinIO API | **9000** | **9000** |
| MinIO console | **9001** | **9001** |

---

## 2. Environment files

### 2.1 Required files

| File | Required for | Status on this machine |
|------|--------------|------------------------|
| `server/.env` | Backend | ✅ Exists |
| `app/.env.local` | Frontend API URL | ❌ **Missing** (copy from `app/.env.example`) |
| `server/.env.example` | Template | ✅ Present |
| `app/.env.example` | Template | ✅ Present |

No root-level `.env` is used. Docker Compose reads optional env vars from shell / `.env` at repo root (not committed).

### 2.2 Frontend env vars

| Variable | Required? | Default / behavior |
|----------|-----------|-------------------|
| `VITE_API_BASE_URL` | **Yes** for real MVP | Unset → no API; auth throws unless mock enabled |
| `VITE_ENABLE_MOCK_AUTH` | No | `true` → allows mock login without API (dev only) |
| `VITE_SUPER_ADMIN_EMAIL` | No | `superadmin@edunor.local` (mock only) |
| `VITE_SUPER_ADMIN_PASSWORD` | No | `EduNorSuper2026!` in dev only |
| `VITE_BASE_PATH` | Build only | `/Edu_Nor/` for GH Pages builds; `/` in Docker staging |

Read in: `app/src/services/http/client.ts` → `getApiBase()`, `app/src/config/superAdmin.ts`.

### 2.3 Backend env vars

Loaded via `dotenv` + Zod in `server/src/env.ts`. **Server fails fast** if required vars invalid.

| Variable | Required | Default | Notes |
|----------|----------|---------|-------|
| `DATABASE_URL` | ✅ | — | `postgresql://edunor:edunor@localhost:5432/edunor` |
| `JWT_SECRET` | ✅ | — | min 16 chars |
| `SUPER_ADMIN_EMAIL` | ✅ | — | Used by seed |
| `SUPER_ADMIN_PASSWORD` | ✅ | — | min 8 chars; used by seed |
| `JWT_ACCESS_EXPIRES_SEC` | No | 900 | |
| `JWT_REFRESH_EXPIRES_DAYS` | No | 7 | |
| `PORT` | No | 3001 | |
| `CORS_ORIGINS` | No | `http://localhost:5173` | Comma-separated |
| `COOKIE_SECURE` | No | false | Set true behind HTTPS |
| `ENABLE_API_DOCS` | No | **false** | Must be `true` for Swagger |
| `APP_PUBLIC_URL` | No | `http://localhost:5173` | Email verify / reset links |
| `CERTIFICATE_HMAC_SECRET` | No | falls back to `JWT_SECRET` | Separate key recommended |
| `CSV_DATA_DIR` | No | `../data/csv` | Learner export on register |
| `QUESTION_BANK_ROOT` | No | auto-resolved | Question bank JSON |
| `RESEND_API_KEY` | No | — | Email won't send without it |
| `RESEND_FROM_EMAIL` | No | `onboarding@resend.dev` | |
| `SKIP_BREACH_CHECK` | No | false | Set `1`/`true` to skip HIBP |
| `S3_*` | No | — | Required only for uploads |
| `CSP_EXTRA_CONNECT_SRC` | No | — | Extra CSP connect-src |

### 2.4 Missing / divergent values in current `server/.env`

Compared to `server/.env.example`, the live `server/.env` is **minimal** and missing:

| Missing var | Impact |
|-------------|--------|
| `ENABLE_API_DOCS=true` | Swagger **disabled** locally (defaults false in `env.ts`) |
| `APP_PUBLIC_URL` | Email links default to `localhost:5173` (OK for native dev) |
| `COOKIE_SECURE` | Defaults false (OK locally) |
| `S3_*` | Upload features fail until MinIO running + vars set |
| `CERTIFICATE_HMAC_SECRET` | Certificates use `JWT_SECRET` (weak separation) |
| `SKIP_BREACH_CHECK` | Password registration may call HIBP API |
| `RESEND_API_KEY` | Forgot-password / verify emails won't send |

### 2.5 Unsafe or unclear env vars

| Issue | Severity | Detail |
|-------|----------|--------|
| Default `JWT_SECRET` in `.env.example` | Medium | Fine for local; must rotate for any shared env |
| `SUPER_ADMIN_PASSWORD` in `.env` + seed | Medium | Expected for local; documented in README |
| `VITE_SUPER_ADMIN_PASSWORD` in frontend bundle | High if set | Only used when `VITE_ENABLE_MOCK_AUTH=true` |
| `SKIP_BREACH_CHECK` undocumented in `.env` | Low | Only in comments in example |
| CORS mismatch: `.env` has `:5173`, staging uses `:8080` | **High for Docker** | API rejects browser requests from `:8080` unless `CORS_ORIGINS` updated |
| `ENABLE_API_DOCS` default false | Low | Surprising for local dev |

---

## 3. Database and Prisma

| Item | Value |
|------|-------|
| **Schema path** | `server/prisma/schema.prisma` |
| **Migrations** | `server/prisma/migrations/` (6 SQL migrations + lock file) |
| **Provider** | `postgresql` |
| **Client** | `@prisma/client` via `server/src/db.ts` |
| **Seed command** | `npm run db:seed` → `tsx prisma/seed.ts` |
| **Migrate (prod-like)** | `npm run db:migrate` → `prisma migrate deploy` |
| **Migrate (dev)** | `npm run db:migrate:dev` → `prisma migrate dev` |

### `DATABASE_URL` format

```
postgresql://USER:PASSWORD@HOST:PORT/DATABASE
```

Example (local): `postgresql://edunor:edunor@localhost:5432/edunor`

Inside Docker staging server container: `postgresql://edunor:edunor@postgres:5432/edunor`

### Can migrations run locally?

**Only if Postgres is running.** On this machine:

```
prisma migrate status → P1001: Can't reach database server at localhost:5432
```

Postgres was **not running** at inspection time. Start with `npm run db:up` or full staging compose.

### Does seed create `super_admin`?

**Yes.** `server/prisma/seed.ts`:

1. Seeds `Permission` + `RolePermission` matrix
2. Creates/updates user from `SUPER_ADMIN_EMAIL` / `SUPER_ADMIN_PASSWORD` with role `super_admin`
3. Creates demo admin `admin@edunor.local` / `AdminDemo2026!` if absent
4. Bootstraps catalog from fixtures if DB empty
5. Bootstraps quizzes snapshot if empty

---

## 4. Backend readiness

### 4.1 Entry and route registration

| Item | Path |
|------|------|
| **Entry** | `server/src/index.ts` |
| **Env loader** | `server/src/env.ts` |
| **Auth plugin** | `server/src/plugins/auth.ts` (JWT Bearer → `req.authUser`) |
| **Helmet** | `server/src/plugins/helmet.ts` |

Routes registered in `index.ts` under `/api/v1`:

- `authRoutes` → `/api/v1/auth`
- `catalogRoutes`, `quizzesPublicRoutes`, `questionsBankPublicRoutes`, `quizAttemptsRoutes`
- `meProgressRoutes`, `meStudyPlanRoutes`, `meCertificatesRoutes`, `meStatsRoutes`
- `meOnboardingRoutes`, `meNotificationsRoutes`, `meNotesRoutes`, `meProfileRoutes`
- `certVerifyRoutes`
- `adminUsersRoutes` → `/api/v1/admin/users`
- `adminCatalogContentRoutes` → `/api/v1/admin/catalog`
- `adminSystemRoutes` → `/api/v1/admin`

### 4.2 Health endpoints

| Endpoint | Purpose |
|----------|---------|
| `GET /health` | `{ status: "ok", time }` — no DB check |
| `GET /ready` | Runs `SELECT 1` via Prisma; 503 if DB down |

Docker `Dockerfile.server` healthcheck uses `/ready`.

### 4.3 CORS

```typescript
// server/src/index.ts
origin: origins from CORS_ORIGINS (comma-split), credentials: true
```

Must include the **exact** frontend origin (scheme + host + port).

### 4.4 Cookie / security

| Mechanism | Detail |
|-----------|--------|
| Refresh cookie | `edunor_refresh`, HttpOnly, Path=`/api/v1/auth`, SameSite=Lax |
| Access token | JWT in `Authorization: Bearer`, not HttpOnly |
| CSRF | Cookie `csrf_token` + header `X-CSRF-Token` on mutating `/api/v1/*` except `/auth` |
| Rate limit | Global 300/min; login 15/min; register 10/hour |
| Helmet | CSP enabled when `ENABLE_API_DOCS=false`; disabled when docs on (Swagger needs inline scripts) |
| Password | bcrypt; policy in `passwordPolicy.ts` |
| Lockout | `LoginAttempt` + `AccountLockout` tables |
| 2FA | TOTP via `otpauth` |

### 4.5 JWT configuration

| Setting | Env var | Default |
|---------|---------|---------|
| Secret | `JWT_SECRET` | required, ≥16 chars |
| Access TTL | `JWT_ACCESS_EXPIRES_SEC` | 900s (15 min) |
| Refresh TTL | `JWT_REFRESH_EXPIRES_DAYS` | 7 days |
| Issuer | hardcoded | `edunor-api` |
| Refresh storage | `RefreshToken` table | SHA-256 hash of plain token |

Implementation: `server/src/lib/tokens.ts`, `server/src/lib/refreshCookie.ts`.

### 4.6 API docs

- Enabled when `ENABLE_API_DOCS=true`
- UI: `http://localhost:3001/documentation`
- JSON: `http://localhost:3001/documentation/json`
- Export script: `server/scripts/export-openapi.ts` fetches live JSON from running server

### 4.7 Why `server/openapi.json` is empty

```json
{ "openapi": "3.0.3", "info": { "title": "EduNor API", "version": "0.2.0" }, "paths": {} }
```

**Cause:** `openapi.json` is a **committed stub**. Real paths are registered at runtime by Fastify route schemas. The export script was not run (or was run against a server without docs / failed).

**Fix:**

```bash
# In server/.env set ENABLE_API_DOCS=true, then:
cd server && npm run dev
# another terminal:
npm run docs:export --prefix server
```

---

## 5. Frontend API connection

### 5.1 Where `VITE_API_BASE_URL` is read

Primary: `app/src/services/http/client.ts` → `getApiBase()`  
Also: `useRemoteApi()` → `!!getApiBase()`

### 5.2 If `VITE_API_BASE_URL` is missing

| Area | Behavior |
|------|----------|
| **Auth login/register** | Throws error *"الخادم غير متصل..."* unless `VITE_ENABLE_MOCK_AUTH=true` |
| **apiFetch()** | Throws *"VITE_API_BASE_URL غير معرّف"* |
| **Curriculum** | Uses bundled `fixtures/demo-catalog/generated/curriculum.json` |
| **Quizzes** | Uses `fixtures/demo-catalog/quizzes` seeds |
| **Admin stores** | Read/write **localStorage** snapshots |
| **Lesson progress API** | Skipped (`useLessonProgress` no-ops) |
| **Quiz attempts API** | Local grading only in `quiz` store |
| **CSRF** | Not fetched (`App.vue` checks `useRemoteApi()`) |

**Not fully silent:** auth fails loudly; learning content **silently** falls back to fixtures.

### 5.3 Auth flow — real vs mock

| Flow | Real API (when `VITE_API_BASE_URL` set) | Mock |
|------|------------------------------------------|------|
| Login | `authService.loginRemote` → JWT + refresh cookie | `ENABLE_MOCK_AUTH=true` only |
| Register | `registerRemote` | Mock only |
| 2FA | `verifyTwoFactorRemote` | N/A (needs API) |
| Logout | `apiLogoutRefresh` + clear storage | Clears storage only |
| Session persist | `edunor_auth` in localStorage/sessionStorage | Same |
| Forgot/reset password | `apiFetch` to `/api/v1/auth/forgot|reset` | Pages exist; need API |
| Verify email | `apiFetch` `/api/v1/auth/verify-email` | Needs API |

### 5.4 Learning flows — real vs fixtures

| Flow | With API | Without API |
|------|----------|-------------|
| Catalog tree | `GET /api/v1/catalog` (+ 1h localStorage cache) | Fixture JSON |
| Quizzes list | `GET /api/v1/quizzes` + question bank | Fixture seeds |
| Quiz attempts | `POST/PATCH /api/v1/quiz-attempts/*` | Client-side only |
| Lesson progress | `GET/POST /api/v1/me/progress*` | localStorage `edunor_completed_lessons` |
| Study plan | `GET /api/v1/me/study-plan` | Not available |
| Stats / leaderboard | `GET /api/v1/me/stats`, `/me/leaderboard` | Not available |
| Certificates | `GET /api/v1/me/certificates*` | Not available |
| Notes | `GET/PUT /api/v1/me/notes*` | Not available |
| Notifications | `GET /api/v1/me/notifications` + SSE | Not available |
| Onboarding | `PATCH /api/v1/me/onboarding` | Local user patch only |

**Catalog mapper note:** Even with API, `curriculum.ts` merges DB flat lists into the **local fixture tree template** (`mapCatalogToStages` clones `curriculumData.stages`). API data alone is not the full source of truth for UI shape.

### 5.5 Admin flows — real vs localStorage

| Store | With API | Without API |
|-------|----------|-------------|
| Users | `adminUsersService` → `/api/v1/admin/users` | `edunor.admin.users` |
| Content | `adminSystemService` snapshots `content` | `edunor.admin.content` |
| Quizzes | snapshots `quizzes` | `edunor.admin.quizzes` |
| Settings | snapshots `settings` | `edunor.admin.settings` |
| Audit | `fetchAuditLogs` / `postAuditLog` | `edunor.admin.audit` |
| Sessions | `fetchAdminSessions` | `edunor.admin.sessions` |

**Important:** Several stores **initialize from localStorage on load** even when API is configured (`adminContent`, `adminQuizzes`, `adminSettings`, `adminAudit`). They only sync after explicit `fetch*()` calls from views.

### 5.6 App bootstrap (`App.vue`)

On mount with remote API:

1. `ensureCsrfToken()`
2. `quizStore.hydrateQuizzesFromApi()`
3. `curriculumStore.hydrateFromApi()`

Failures fall back to fixtures with swallowed errors.

---

## 6. Admin-critical localStorage

### 6.1 Inventory

| File | Key(s) | Critical? | Recommendation |
|------|--------|-----------|----------------|
| `stores/admin/adminUsers.ts` | `edunor.admin.users` | **Yes** | **Replace** — API path exists; remove local writes when `getApiBase()`; don't seed mock users when API on |
| `stores/admin/adminContent.ts` | `edunor.admin.content` | **Yes** | **Replace** — use `/api/v1/admin/snapshots/content` or catalog-model; stop initializing from localStorage when API on |
| `stores/admin/adminQuizzes.ts` | `edunor.admin.quizzes` | **Yes** | **Replace** — snapshot API; relational quiz tables on server |
| `stores/admin/adminSettings.ts` | `edunor.admin.settings` | **Yes** | **Replace** — snapshot `settings`; keep `applyBranding()` |
| `stores/admin/adminAudit.ts` | `edunor.admin.audit` | **Yes** | **Replace** — server `AuditLog`; local only for offline dev demo |
| `stores/admin/adminSessions.ts` | `edunor.admin.sessions` | Medium | **Replace** when API on; mock seed only without API |
| `lib/authStorage.ts` | `edunor_auth`, `edunor_auth_mode` | **Yes (session)** | **Keep** — stores user + access token; refresh in HttpOnly cookie |
| `stores/curriculum.ts` | `edunor_completed_lessons` | **Yes** | **Replace** — prefer `/me/progress`; keep as offline cache only |
| `stores/curriculum.ts` | `edunor_catalog_cache`, `edunor_catalog_cache_time` | Low | **Keep** as read-through cache (1h TTL) |
| `stores/auth.ts` | `edunor_2fa_ticket` (sessionStorage) | Medium | **Keep** — ephemeral 2FA handoff |
| `composables/useImpersonate.ts` | `edunor.impersonate.origin`, `.mode` | Medium | **Keep** — session handoff for impersonation |
| `lib/loginThrottle.ts` | `edunor.loginThrottle` | Low | **Keep** — client UX; server has real lockout |
| `stores/theme.ts` | `edunor.theme` | Low | **Keep** — UI preference |
| `lib/backup.ts` | all `localStorage` keys | Low | **Keep** — admin export/import tool |

### 6.2 Per-domain summary

| Domain | Current state | Target for local MVP |
|--------|---------------|----------------------|
| **Admin users** | Dual path; API complete | API only when `VITE_API_BASE_URL` set |
| **Admin content** | Snapshot JSON via API; localStorage fallback | Fetch on admin layout mount; no silent local init |
| **Admin settings** | Same | Same |
| **Admin audit** | POST to API when configured; else local | API only |
| **Quizzes (admin)** | Snapshot | API only; ensure seed populates DB |
| **Catalog (student)** | API + fixture merge + cache | API primary; document fixture template dependency |
| **Progress** | Dual: localStorage + API hook | API authoritative; merge on load |
| **Auth** | API + token storage | Keep; require `VITE_API_BASE_URL` for MVP |

---

## 7. Design system route

| Item | Detail |
|------|--------|
| **Registered in** | `app/src/router/publicRoutes.ts` lines 11–16 |
| **Path** | `/design-system` |
| **Component** | `views/DesignSystem.vue` |
| **Auth** | None — public |
| **Local dev** | ✅ Accessible at `http://localhost:5173/design-system` |
| **Production build** | ✅ Still included — **not gated** |

### How to gate behind `import.meta.env.DEV`

Option A — conditional route registration in `publicRoutes.ts`:

```typescript
...(import.meta.env.DEV
  ? [{
      path: '/design-system',
      name: 'design-system',
      component: () => import('@/views/DesignSystem.vue'),
      meta: { title: 'نظام التصميم — إديو نور' }
    }]
  : [])
```

Option B — route guard in `router/index.ts`:

```typescript
if (to.name === 'design-system' && !import.meta.env.DEV) {
  return { name: 'not-found' };
}
```

---

## 8. Tests and quality

### 8.1 Commands

| Kind | Command | Present? |
|------|---------|----------|
| Frontend tests | `cd app && npm test` | ✅ Vitest |
| Backend tests | `cd server && npm test` | ✅ Vitest |
| Frontend typecheck | `cd app && npm run build` (includes `vue-tsc -b`) | ✅ |
| Backend typecheck | `cd server && npm run build` | ✅ `tsc` |
| E2E | `npm run test:e2e` (repo root) | ✅ Playwright |
| **Lint** | — | ❌ **No ESLint script** in any `package.json` |

### 8.2 Local test results (this inspection)

| Suite | Result |
|-------|--------|
| `server` Vitest | ✅ **31 passed** (4 files) |
| `app` Vitest | ✅ **47 passed** (8 files) |
| `app` production build | ❌ **Fails** — `VerifyEmailPage.vue` references `refreshSession` not exported from `useAuth()` |

### 8.3 Missing tests for critical paths

| Path | Coverage |
|------|----------|
| Auth register + email verify flow | Partial (auth store only) |
| CSRF + cookie refresh integration | None E2E |
| Admin snapshot save/load | None |
| Catalog bootstrap from DB | None |
| Full quiz attempt server scoring | Partial (`quiz-attempts.routes.test.ts`) |
| `curriculum.ts` API mapper | Some store tests |
| Docker compose smoke | None |
| Frontend `admin*` stores with API | None |

---

## 9. Local MVP blockers

### P0 — Must fix before reliable local MVP

| ID | Blocker | Evidence |
|----|---------|----------|
| P0-1 | **Postgres not running / not migrated** | `prisma migrate status` → P1001 on this machine |
| P0-2 | **`app/.env.local` missing** | No `VITE_API_BASE_URL` → frontend disconnected from API |
| P0-3 | **Frontend build broken** | `VerifyEmailPage.vue` → `refreshSession` missing from `useAuth` |
| P0-4 | **CORS mismatch for Docker path** | `server/.env` allows `:5173` only; staging app is `:8080` |
| P0-5 | **Admin stores init from localStorage before API fetch** | Stale data shown even when API configured |

### P1 — High impact on correctness

| ID | Blocker | Evidence |
|----|---------|----------|
| P1-1 | **Dual progress tracking** | `edunor_completed_lessons` vs `/me/progress` |
| P1-2 | **Catalog uses fixture tree as template** | `mapCatalogToStages` clones local JSON |
| P1-3 | **`ENABLE_API_DOCS=false` in practice** | Not set in `server/.env`; empty `openapi.json` |
| P1-4 | **No single documented “local MVP” script** | README split across `app/` and `server/` |
| P1-5 | **Email flows need Resend** | Forgot/verify won't work without `RESEND_API_KEY` |
| P1-6 | **MinIO not in `server/.env`** | Upload path untested locally |

### P2 — Quality / maintainability

| ID | Blocker |
|----|---------|
| P2-1 | No lint in CI or package scripts |
| P2-2 | E2E tests not wired to CI |
| P2-3 | `/design-system` exposed in production builds |
| P2-4 | `openapi.json` stub misleads codegen consumers |
| P2-5 | Mock auth path still in codebase (`VITE_ENABLE_MOCK_AUTH`) |

---

## 10. Recommended first implementation plan

### PR 1 — Local bootstrap & connectivity

**Goal:** One-command local MVP with frontend ↔ API ↔ Postgres working on native dev ports.

**Files to change:**

| File | Change |
|------|--------|
| `app/.env.example` | Add comment block “copy to `.env.local` (required)” |
| `scripts/local-dev.sh` (new) | Orchestrate `db:up`, migrate, seed, print URLs |
| `server/.env.example` | Add `ENABLE_API_DOCS=true`, `SKIP_BREACH_CHECK=1` as local defaults |
| `README.md` or `docs/LOCAL_DEV.md` (new) | Single canonical startup doc |
| `app/src/composables/useAuth.ts` | Add `refreshSession()` calling `GET /api/v1/auth/me` + `patchSessionUser` |
| `app/src/views/VerifyEmailPage.vue` | Use fixed `refreshSession` (or remove call if unnecessary) |

**Exact changes:**

1. Create `app/.env.local` from example with `VITE_API_BASE_URL=http://localhost:3001`
2. Ensure `server/.env` includes:
   ```env
   ENABLE_API_DOCS=true
   CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080
   SKIP_BREACH_CHECK=1
   APP_PUBLIC_URL=http://localhost:5173
   ```
3. Add `refreshSession` to `useAuth`:
   ```typescript
   async function refreshSession() {
     const res = await apiFetch('/api/v1/auth/me');
     if (!res.ok) return;
     const { user } = await res.json();
     store.patchSessionUser(user);
   }
   ```
4. Add `scripts/local-dev.sh`:
   ```bash
   npm run db:up
   npm run db:migrate --prefix server
   npm run db:seed --prefix server
   echo "Run: npm run dev:server & npm run dev:app"
   ```

**Acceptance criteria:**

- [ ] `npm run db:up` → Postgres healthy on 5432
- [ ] `npm run db:migrate` + `db:seed` succeed
- [ ] `curl http://localhost:3001/ready` → `{ "status": "ready", "db": "ok" }`
- [ ] `app/.env.local` present; login at `:5173` hits API (network tab shows `/api/v1/auth/login`)
- [ ] `npm run build` in `app/` passes
- [ ] Super admin login: `superadmin@edunor.local` / seed password → `/admin` loads

**Test commands:**

```bash
npm run db:up
npm run db:migrate --prefix server && npm run db:seed --prefix server
cd server && npm test
cd app && npm test && npm run build
# manual: npm run dev:server & npm run dev:app
```

---

### PR 2 — API-first admin stores (no silent localStorage)

**Goal:** When `VITE_API_BASE_URL` is set, admin and progress data never reads/writes admin-critical localStorage.

**Files to change:**

| File | Change |
|------|--------|
| `app/src/stores/admin/adminUsers.ts` | Init `[]` when API; never `readStorage()` if `getApiBase()` |
| `app/src/stores/admin/adminContent.ts` | Init empty skeleton when API; `fetchContent()` on store init |
| `app/src/stores/admin/adminQuizzes.ts` | Same pattern |
| `app/src/stores/admin/adminSettings.ts` | Same; remove localStorage save when API |
| `app/src/stores/admin/adminAudit.ts` | Start `[]` when API; always `fetchLogs()` from server |
| `app/src/stores/admin/adminSessions.ts` | Don't seed mock sessions when API |
| `app/src/components/admin/layout/AdminLayout.vue` | `onMounted`: `Promise.all([fetchUsers, fetchContent, fetchQuizzes, fetchSettings, fetchLogs, fetchSessions])` |
| `app/src/stores/curriculum.ts` | On API load, merge progress from `/me/progress` not only localStorage |
| `app/src/components/common/ApiModeBanner.vue` (new) | Show when `!getApiBase()`: "وضع تجريبي — البيانات محلية" |

**Exact changes:**

1. Replace `ref(readStorage())` with:
   ```typescript
   const data = ref<ContentStore>(getApiBase() ? { subjects: [], lessons: [] } : readStorage());
   ```
2. In `save()` / `saveLocalSnapshot()`, guard:
   ```typescript
   if (getApiBase()) return; // API path only
   ```
3. `AdminLayout.vue` mounted hook calls all admin fetches.
4. `curriculum.ts` `hydrateFromApi` success → if authed, call `fetchMyLessonProgress()` and `mergeCompletedFromServer`.
5. Add dev-only banner in `App.vue` when `!useRemoteApi()`.

**Acceptance criteria:**

- [ ] With `VITE_API_BASE_URL` set, `localStorage` has no writes to `edunor.admin.*` keys after admin session
- [ ] Create user in admin → survives page reload → user exists in Postgres
- [ ] Edit settings in admin → `GET /api/v1/admin/snapshots/settings` reflects change
- [ ] Complete lesson logged in → `LessonProgress` row in DB; dashboard reflects it
- [ ] Without `VITE_API_BASE_URL`, banner shows demo mode; app still usable with fixtures

**Test commands:**

```bash
cd app && npm test
# Add store test: adminUsers does not call localStorage when getApiBase mocked
npm run test:e2e -- e2e/admin.spec.ts   # with server running
```

---

### PR 3 — Docker staging parity + OpenAPI + smoke test

**Goal:** `docker compose -f docker-compose.staging.yml up` works end-to-end; API documented; regression guard.

**Files to change:**

| File | Change |
|------|--------|
| `docker-compose.staging.yml` | Document required env; ensure `CORS_ORIGINS` includes `:8080` (already default) |
| `server/.env.example` | Document Docker vs native CORS |
| `server/openapi.json` | Regenerate from running server (or CI step) |
| `scripts/smoke-local.sh` (new) | curl `/health`, `/ready`, `/api/v1/catalog`, login |
| `.github/workflows/db-smoke.yml` | Optionally add `npm test` for server |
| `e2e/playwright.config.ts` | Document `E2E_API_URL` / webServer block for local |
| `app/src/router/publicRoutes.ts` | Gate `/design-system` with `import.meta.env.DEV` |

**Exact changes:**

1. Run with docs enabled in staging (already `ENABLE_API_DOCS:-true`).
2. After stack up:
   ```bash
   npm run docs:export --prefix server
   npm run gen:api --prefix server
   git add server/openapi.json app/src/types/api.ts
   ```
3. `scripts/smoke-local.sh`:
   ```bash
   set -e
   curl -sf http://localhost:3001/ready
   curl -sf http://localhost:3001/api/v1/catalog | head -c 200
   curl -sf -o /dev/null -w "%{http_code}" http://localhost:8080/
   ```
4. Gate design-system route (see §7).
5. Add `compose:staging:smoke` npm script at root.

**Acceptance criteria:**

- [ ] `npm run compose:staging` → all 4 containers healthy
- [ ] Browser at `http://localhost:8080` can login and load subjects (no CORS errors)
- [ ] `http://localhost:3001/documentation` loads
- [ ] `server/openapi.json` has non-empty `paths`
- [ ] `scripts/smoke-local.sh` exits 0
- [ ] `/design-system` returns 404 in production build (`npm run build && npm run preview`)

**Test commands:**

```bash
docker compose -f docker-compose.staging.yml up --build -d
./scripts/smoke-local.sh
npm run test:e2e
cd server && npm test
```

---

## Appendix A — Verified local state (this machine)

| Check | Result |
|-------|--------|
| `server/.env` | Present (Postgres URL, JWT, CORS :5173) |
| `app/.env.local` | **Missing** |
| Postgres `:5432` | **Not reachable** at inspection |
| Docker | Installed |
| Server tests | 31/31 pass |
| App tests | 47/47 pass |
| App build | **Fails** (TS error in VerifyEmailPage) |

---

## Appendix B — Minimal env templates for copy-paste

**`app/.env.local`**

```env
VITE_API_BASE_URL=http://localhost:3001
```

**`server/.env` additions for local MVP**

```env
ENABLE_API_DOCS=true
SKIP_BREACH_CHECK=1
APP_PUBLIC_URL=http://localhost:5173
CORS_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,http://localhost:8080,http://127.0.0.1:8080
```

---

*End of local stabilization report.*

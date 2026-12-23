# EduTor / EduNor — Cross-Functional Platform Audit Report

**Audit date:** July 8, 2026  
**Auditors:** Product (EdTech) · UX/UI (Educational UX) · Full-Stack Engineering  
**Repository:** [eslammohamed-1/Edu_Nor](https://github.com/eslammohamed-1/Edu_Nor)  
**Scope:** Full codebase, plans, API, database schema, and deployment configuration

> **Naming note:** The audit request references **EduTor**. The actual product in this repository is **EduNor** (Arabic: **إديو نور**). There is no separate “EduTor” codebase. This report treats EduTor as the requested audit name and maps all findings to the EduNor implementation.

---

## Executive Summary

EduNor is an Arabic-first (RTL) online learning platform for Egyptian K–12 students (primary, preparatory, secondary). It combines a Vue 3 SPA, a Fastify + Prisma + PostgreSQL API, CSV-driven curriculum catalog, a 13-type quiz engine, student dashboards with gamification, and a super-admin console.

The platform is **past pure prototype** but **not yet production-complete**. Foundation UI and learning flows exist; backend auth, progress, quiz attempts, certificates, and gamification are implemented. Admin analytics, content authoring, i18n, full test coverage, observability, and teacher workflows remain partial or planned.

**Overall maturity:** ~60–70% toward MVP · ~35–45% toward production-grade SaaS

---

## 1. Product Overview

### What is EduNor?

EduNor (إديو نور) is an online educational platform targeting Egyptian students in grades 1–12. Tagline: **“Learn • Grow • Succeed”** / **“افهم مش تحفظ”** (Understand, don’t memorize).

It delivers curriculum-aligned subjects, video/text lessons, interactive quizzes, student progress tracking, certificates, leaderboards, and an admin console for content and user management.

### What problem does it solve?

| Problem | EduNor approach |
|---------|-----------------|
| Rote memorization without understanding | Lesson-first content + explanatory quizzes |
| Fragmented study resources | Structured catalog: stage → grade → subject → course → chapter → lesson |
| Low engagement | Gamification (points, streaks, badges, leaderboard) |
| Weak visibility for admins | Super-admin dashboard, user CRUD, audit log, analytics (partial) |
| Access on mobile / weak networks | Mobile-first design; PWA shell configured (offline not complete) |

### Target users

| Segment | Description |
|---------|-------------|
| **Primary students** (ابتدائي) | Grades 1–6 |
| **Preparatory students** (إعدادي) | Grades 7–9 |
| **Secondary students** (ثانوي) | Grades 10–12, with scientific/literary tracks |
| **Parents** (implicit) | Indirect via student accounts; no dedicated parent portal |
| **Platform operators** | Super admins managing content, users, security |

Geographic focus: **Egypt** (EG curriculum, Arabic UI, Cairo/Poppins typography).

### Main user roles

| Role | DB enum | Access today |
|------|---------|--------------|
| **Student** | `student` | Learning routes, dashboard, quizzes, profile, certificates |
| **Teacher** | `teacher` | Defined in schema + permissions model; **no dedicated teacher UI or class model** |
| **Admin** | `admin` | Permissions defined; **no separate `/admin` for non–super-admin** |
| **Super Admin** | `super_admin` | Full `/admin/*` console |

Permission codes (frontend + seed): `users:read/write/delete`, `content:read/write/delete`, `analytics:read`, `settings:write`, `billing:read`, `audit:read`.

### Core features currently available

#### Public / learning
- Landing page with hero, stats, features, stages, CTA
- Subject catalog (`/subjects`, `/subjects/:slug`)
- Course/chapter/lesson browsing
- Lesson viewer (video URL, content, key points)
- Quiz list and quiz taking (`/quiz`, `/quiz/:quizId`)
- 13 quiz renderers wired in UI (some may still use placeholder fallbacks for edge types)
- Certificate public verification (`/cert/verify/:certificateId`)

#### Student (authenticated)
- Registration with stage/grade/track
- Login, forgot/reset password, email verification, 2FA (TOTP)
- Onboarding flow (grade/subject preferences)
- Dashboard with stats, recent lessons, progress
- Study plan (`/study-plan`)
- My notes per lesson (`/my-notes`)
- Leaderboard (`/leaderboard`)
- Profile management
- Certificates (`/certificates/:id`)

#### Super Admin
- Dashboard (KPIs — partially mock)
- User management (CRUD)
- Subject / lesson / quiz management
- Quiz builder (`/admin/quizzes/:id/edit`)
- Analytics page (mostly seeded/mock chart data)
- Settings & branding
- Audit log viewer
- Security & sessions

#### Backend / infrastructure
- JWT + HttpOnly refresh cookie auth
- PostgreSQL + Prisma migrations
- Quiz attempts persisted server-side
- Lesson progress API
- Gamification (points, streaks, badges)
- S3-compatible storage hooks (MinIO local)
- OpenAPI scaffolding (export path exists; `openapi.json` currently empty)
- Docker Compose staging stack
- GitHub Pages frontend deploy
- DB migrate smoke CI

### Features planned but not fully implemented

| Area | Planned (from `plans/`) | Status |
|------|-------------------------|--------|
| Teacher role + classes | U5, SA3 | Schema only |
| Assignments / homework | U5 | Not started |
| Discussion / Q&A | U5 | Not started |
| AI recommendations / tutoring | — | **No AI integration in codebase** |
| Full English i18n | U9 | Hardcoded Arabic |
| Rich content authoring (WYSIWYG, uploads) | U4 | `videoUrl` text only |
| Real admin analytics from DB | U6 | Mock charts |
| PWA offline lessons | U10 | Manifest only |
| Sentry / Prometheus / backups | U8 | Not wired |
| Full OpenAPI docs | U1 | Empty export |
| Billing / payments | SA plans | Permission stub only |
| Playwright E2E in CI | U7 | Tests exist locally, not in CI |
| WCAG 2.1 AA audit | U9 | Partial |

---

## 2. User Journey

### 2.1 Anonymous visitor

```
Home (/) → Browse subjects (/subjects) → Subject page → Lesson preview
         → Register (/register) OR Login (/login)
```

**Goal:** Discover value and convert to registration.

**Friction points:**
- GitHub Pages deploy has **no API** unless `VITE_API_BASE_URL` points to a live backend — registration/login fail without backend.
- Marketing stats on landing are **seed/fixture data**, not live metrics.

### 2.2 New student

```
Register → (optional email verify) → Onboarding (/onboarding)
       → Dashboard (/dashboard) → Study plan / Subjects → Lesson → Quiz
       → Progress saved → Certificate (on completion) → Leaderboard
```

**Goal:** Complete first lesson and first quiz; build habit.

**Implemented guards:**
- Router forces onboarding until `onboardingCompleted` is true.
- Post-login redirect respects `?redirect=` query.

**Confusion / friction:**
| Step | Issue |
|------|-------|
| Registration | Long form: name, email, phone, password, stage, grade, track |
| Email verification | Soft verification — user can still use app; unclear UX |
| Subject discovery | Large catalog (23 subjects × 12 grades) without strong personalization until onboarding completes |
| Quiz vs lesson link | Quiz list is separate route; not always obvious from lesson context |
| Progress | Hybrid: API when configured, localStorage fallback in some curriculum store paths |

### 2.3 Returning student

```
Login → Dashboard → Resume lesson / quiz → Notes / certificates / profile
```

**Strengths:** Dashboard aggregates recent activity; gamification visible on stats API.

**Pain:** Notifications exist in API but may not be prominent in navbar UX.

### 2.4 Super Admin

```
Login (super_admin) → /admin dashboard → Users / Content / Quizzes / Analytics / Settings / Audit / Security
```

**Goal:** Manage users, publish content, review platform health.

**Friction:**
| Step | Issue |
|------|-------|
| Data source split | Admin stores still use **localStorage** when API absent; API when `VITE_API_BASE_URL` set |
| Content editing | No drag-reorder chapters; limited media upload |
| Quiz builder | Complex types need validation; preview incomplete |
| Analytics | Charts use `seededSeries()` mock — misleading for decisions |
| Mobile admin | Data tables not optimized for small screens |

### 2.5 Teacher / Admin (non–super-admin)

**Journey: not implemented.** Teachers have permission seeds but no routes or dashboards.

### Where users usually get confused

1. **Mock vs real API mode** — behavior changes dramatically without `VITE_API_BASE_URL`.
2. **Quiz types** — some advanced types may show placeholder UI if payload shape mismatches.
3. **Certificate issuance rules** — not surfaced clearly to students pre-completion.
4. **Admin analytics** — looks real but is largely generated.
5. **GitHub Pages URL** — SPA base path `/Edu_Nor/` vs local `/`.

### Steps that feel too long, unclear, or unnecessary

| Step | Verdict |
|------|---------|
| Full registration before any content preview | Could allow guest lesson preview (partially possible via public routes) |
| Onboarding + registration | Two setup flows back-to-back |
| Design system page (`/design-system`) | Dev/demo page exposed in production routes |
| Duplicate quiz routes (`/quiz` and `/quiz/:quizId` same component) | OK technically; list vs take could be clearer in nav |
| Admin snapshot sync | Operator must understand DB vs snapshot vs CSV pipeline |

---

## 3. Current Website Structure

### 3.1 All pages / screens

#### Public routes (`publicRoutes.ts`)

| Path | Name | Purpose |
|------|------|---------|
| `/` | home | Landing / marketing |
| `/design-system` | design-system | Internal design system showcase |
| `/login` | login | Student/admin login |
| `/forgot-password` | forgot-password | Password recovery request |
| `/reset-password` | reset-password | Set new password |
| `/two-factor` | two-factor | TOTP verification |
| `/register` | register | Student signup |
| `/verify-email` | verify-email | Email confirmation |
| `/cert/verify/:certificateId` | cert-verify | Public certificate validation |

#### Learning routes (`learningRoutes.ts`)

| Path | Name | Purpose |
|------|------|---------|
| `/subjects` | subjects | All subjects grid |
| `/subjects/:subjectSlug` | subject | Courses for a subject |
| `/lessons/:lessonId` | lesson | Lesson player & content |
| `/quiz` | quiz-list | Quiz catalog |
| `/quiz/:quizId` | quiz | Take specific quiz |

#### Student routes (`studentRoutes.ts`) — requires auth

| Path | Name | Purpose |
|------|------|---------|
| `/dashboard` | dashboard | Student home |
| `/study-plan` | study-plan | Personalized study plan |
| `/profile` | profile | Account settings |
| `/certificates/:certificateId` | certificate | View earned certificate |
| `/onboarding` | onboarding | First-run setup |
| `/leaderboard` | leaderboard | Weekly rankings |
| `/my-notes` | my-notes | Lesson notes |

#### Admin routes (`adminRoutes.ts`) — requires `super_admin`

| Path | Name | Purpose |
|------|------|---------|
| `/admin` | admin | Admin dashboard |
| `/admin/users` | admin-users | User list |
| `/admin/users/:id` | admin-user-detail | User detail |
| `/admin/subjects` | admin-subjects | Subject CRUD |
| `/admin/lessons` | admin-lessons | Lesson CRUD |
| `/admin/quizzes` | admin-quizzes | Quiz list |
| `/admin/quizzes/:id/edit` | admin-quiz-builder | Quiz editor |
| `/admin/analytics` | admin-analytics | Reports |
| `/admin/settings` | admin-settings | Platform settings |
| `/admin/audit` | admin-audit | Audit log |
| `/admin/security` | admin-security | Sessions & 2FA |

#### Fallback

| Path | Name | Purpose |
|------|------|---------|
| `/*` | not-found | 404 page |

**Total: 32 distinct screens** (including admin children).

### 3.2 Screenshots

Screenshots are **not stored in the repository** as audit artifacts. Available static assets:

| Asset | Path |
|-------|------|
| Logo | `photo/logo.jpeg` |
| Hero illustration | `app/public/images/hero_illustration.png`, `app/src/assets/hero.png` |
| PWA icons | `app/public/icon-192.png`, `icon-512.png` |

**Recommended:** Capture screenshots from `docker compose -f docker-compose.staging.yml up` at `http://localhost:8080` and `http://localhost:3001/documentation`.

### 3.3 Missing or duplicated pages

| Item | Notes |
|------|-------|
| **Missing: Teacher dashboard** | Role exists, no UI |
| **Missing: Parent portal** | Not planned in routes |
| **Missing: Billing / subscriptions** | Permission stub only |
| **Missing: Help / FAQ / contact** | No support pages |
| **Missing: Privacy / Terms** | Legal pages absent |
| **Missing: Course detail as standalone** | Course nested under subject slug |
| **Duplicate:** `/quiz` and `/quiz/:quizId` | Same `QuizPage.vue` — acceptable pattern |
| **Dev-only exposed:** `/design-system` | Should be dev-flagged or removed in production |
| **Legacy:** `AdminPage.vue` exists in tree but **not routed** (replaced by `AdminDashboard.vue`) |

### 3.4 Navigation problems

| Issue | Impact |
|-------|--------|
| Admin link only for `super_admin` | Correct, but `admin`/`teacher` roles have no nav destination |
| Learning vs student areas split | Navbar must bridge public catalog and authenticated dashboard |
| No global search (student) | Hard to find lessons across subjects |
| Breadcrumbs inconsistent | Admin has breadcrumbs; student/learning areas less consistent |
| GitHub Pages base path | Links break if `VITE_BASE_PATH` misconfigured |

---

## 4. UI/UX Assessment

### 4.1 Design system

**Source of truth:** `skill/edunor_brand_guide.md` → implemented in `app/src/assets/css/variables.css`

| Element | Implementation |
|---------|----------------|
| CSS approach | Vanilla CSS + design tokens (not Tailwind/Bootstrap) |
| Components | `AppButton`, `AppCard`, `AppInput`, `AppBadge`, `AppModal`, `AppToast`, `AppProgressBar`, `AppSkeleton`, `AppIcon` |
| Icons | Lucide (`lucide-vue-next`) |
| Fonts | Cairo (AR) + Poppins (EN) via Google Fonts |
| Direction | RTL-first (`dir="rtl"` on root) |
| Dark mode | CSS variables for dark palette; `useTheme` composable — **not applied uniformly** |

### 4.2 Consistency

| Element | Consistent? | Notes |
|---------|-------------|-------|
| Colors | ✅ Strong | Navy `#1E3A5F`, Gold `#F4A825`, Teal `#2EC4B6` |
| Typography scale | ✅ | Defined tokens |
| Spacing (4px grid) | ✅ | `--space-*` tokens |
| Buttons | ✅ | Variants: primary, secondary, ghost, danger |
| Cards | ✅ | 12px radius, hover lift |
| Forms | ✅ | 44px height, focus ring |
| Admin tables | ⚠️ | Custom `DataTable` — denser than student UI |
| Loading/empty states | ⚠️ | Skeleton exists; not used everywhere |

### 4.3 Mobile responsiveness

- **Approach:** Mobile-first per brand guide (breakpoints: 480, 768, 1024, 1280, 1440px)
- **Strengths:** Landing, subject cards, lesson cards adapt well
- **Weaknesses:** Admin data tables, quiz builder, wide analytics charts overflow on small screens
- **Touch targets:** Brand guide specifies 44×44px minimum — mostly followed on buttons

### 4.4 Strongest screens (visual)

1. **Home / landing** — polished hero, wave SVG, floating stat cards, brand gradients
2. **Subjects grid** — colorful subject cards with icons
3. **Design system page** — comprehensive component gallery
4. **Student dashboard** — clear stat cards and recent lessons layout

### 4.5 Weakest screens (visual)

1. **Admin analytics** — basic SVG bars, mock data undermines trust
2. **Admin quiz builder** — dense forms, weak visual hierarchy for 13 question types
3. **Placeholder quiz renderer** — fallback text for unsupported payloads
4. **404 page** — functional but minimal
5. **Some auth pages** — adequate but less distinctive than landing

### 4.6 Accessibility issues

| Issue | Severity | Location |
|-------|----------|----------|
| No automated axe/CI gate | High | Process |
| Hardcoded Arabic only | Medium | All views |
| `prefers-reduced-motion` partially documented | Medium | Animations CSS |
| Form errors not always `aria-live` | Medium | Auth forms |
| Admin tables: sortable headers may lack `scope` | Medium | `DataTable.vue` |
| Focus indicators defined in CSS | Low | Generally present |
| Color contrast documented in brand guide | Low | AA compliant pairs listed |

---

## 5. Technical Stack

### 5.1 Frontend

| Layer | Technology |
|-------|------------|
| Framework | **Vue 3.5** + **TypeScript** |
| Build | **Vite 8** |
| Router | Vue Router 4 |
| State | Pinia 3 |
| Validation | Zod |
| PWA | `vite-plugin-pwa` |
| Video | `hls.js` |
| PDF export | jspdf + html2canvas |
| Tests | Vitest + Vue Test Utils |

### 5.2 Backend

| Layer | Technology |
|-------|------------|
| Runtime | **Node.js ≥ 20.10** |
| Framework | **Fastify 5** |
| ORM | **Prisma 6** |
| Database | **PostgreSQL 16** |
| Auth | JWT (access) + hashed refresh tokens (HttpOnly cookie) |
| Password | bcrypt |
| 2FA | TOTP (`otpauth`) |
| Email | Resend |
| Storage | AWS SDK S3 (MinIO/R2 compatible) |
| API docs | `@fastify/swagger` + swagger-ui |
| Security | `@fastify/helmet`, `@fastify/rate-limit`, CORS, CSRF token endpoint |
| Tests | Vitest + supertest |

### 5.3 Database

PostgreSQL via Prisma. See **Section 11** for schema summary.

Legacy: SQLite migration scripts exist (`migrate:sqlite`).

### 5.4 Authentication system

| Feature | Status |
|---------|--------|
| Register / login | ✅ API |
| Refresh token rotation | ✅ |
| Logout | ✅ |
| Forgot / reset password | ✅ |
| Email verification | ✅ |
| 2FA TOTP + recovery codes | ✅ |
| Account lockout | ✅ `LoginAttempt` + `AccountLockout` |
| CSRF token | ✅ `GET /api/v1/auth/csrf` |
| Mock auth (no API) | ✅ Dev only via `ENABLE_MOCK_AUTH` |

### 5.5 API endpoints

Base: `http://localhost:3001` · Prefix: `/api/v1`  
Health: `GET /health`, `GET /ready`  
Docs (if `ENABLE_API_DOCS=true`): `/documentation`, `/documentation/json`

#### Auth — `/api/v1/auth`

| Method | Path | Description |
|--------|------|-------------|
| GET | `/csrf` | CSRF token |
| POST | `/login` | Login (rate limited) |
| POST | `/register` | Student registration |
| POST | `/forgot` | Password reset email |
| POST | `/reset` | Reset password |
| POST | `/verify-email` | Confirm email |
| POST | `/refresh` | Refresh access token |
| POST | `/logout` | Revoke refresh token |
| GET | `/me` | Current user |
| GET | `/verify` | Validate bearer token |
| POST | `/2fa/verify` | Complete 2FA login |
| POST | `/2fa/setup` | Begin 2FA setup |
| POST | `/2fa/enable` | Enable 2FA |
| POST | `/2fa/disable` | Disable 2FA |

#### Public content

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/v1/catalog` | Learner catalog tree |
| GET | `/api/v1/quizzes` | Published quizzes |
| GET | `/api/v1/questions-bank/...` | Question bank files |
| GET | `/api/v1/cert/verify/:id` | Certificate verification |

#### Quiz attempts — `/api/v1`

| Method | Path | Description |
|--------|------|-------------|
| POST | `/quiz-attempts` | Start attempt |
| PATCH | `/quiz-attempts/:id/answer` | Submit answer |
| POST | `/quiz-attempts/:id/finish` | Finish & score |

#### Student — `/api/v1/me/*`

| Method | Path | Description |
|--------|------|-------------|
| GET | `/me/progress` | Lesson progress list |
| POST | `/me/progress/lesson` | Update lesson progress |
| GET | `/me/study-plan` | Study plan |
| GET | `/me/stats` | Gamification stats |
| GET | `/me/leaderboard` | Weekly leaderboard |
| PATCH | `/me/onboarding` | Complete onboarding |
| GET | `/me/certificates` | List certificates |
| GET | `/me/certificates/:id` | Certificate detail |
| GET/POST/PUT/DELETE | `/me/notes...` | Lesson notes |
| GET/PATCH | `/me/notifications...` | Notifications + SSE stream |
| PATCH | `/me/profile` | Update profile |
| POST | `/me/profile/change-password` | Change password |

#### Admin — `/api/v1/admin` (super_admin only)

| Method | Path | Description |
|--------|------|-------------|
| GET/POST/PATCH/DELETE | `/admin/users` | User CRUD |
| GET | `/admin/catalog/catalog-model` | Full content tree |
| POST | `/admin/catalog/snapshot-from-db` | Rebuild content snapshot |
| DELETE/PATCH | `/admin/catalog/subjects\|courses\|lessons/:id` | Catalog mutations |
| GET/PUT | `/admin/snapshots/:key` | Legacy snapshots (`content`, `quizzes`, `settings`) |
| GET/POST/DELETE | `/admin/audit`, `/admin/sessions`, `/admin/impersonate` | System routes in `admin/system.ts` |

> **Note:** `server/openapi.json` is currently `{ "paths": {} }`. Run `npm run docs:export` with docs enabled for full spec.

### 5.6 AI integration

**None.** No OpenAI, Anthropic, or other LLM dependencies. Question `source` field in content plan allows `"ai"` as metadata only.

### 5.7 Cloud hosting & deployment

| Component | Current setup |
|-----------|---------------|
| **Frontend** | GitHub Actions → GitHub Pages (`.github/workflows/deploy.yml`) |
| **API** | Local Docker / manual deploy — **no production API workflow in repo** |
| **Database** | Docker Postgres locally; Neon/Supabase documented in README |
| **Object storage** | MinIO in `docker-compose.staging.yml` |
| **CI** | `db-smoke.yml` (Prisma migrate on PR) |
| **Staging** | `docker-compose.staging.yml` (app:8080, api:3001, postgres, minio) |

**Likely GitHub Pages URL:** `https://eslammohamed-1.github.io/Edu_Nor/` (requires verification in repo Settings → Pages).

**Planned domain (settings UI):** `https://edunor.com` — not confirmed live.

---

## 6. Code Quality

### 6.1 Project structure

```
Edu_Nor/
├── app/                 # Vue 3 SPA
│   ├── src/
│   │   ├── components/  # common, layout, courses, quiz, admin, dashboard
│   │   ├── views/       # Page-level routes
│   │   ├── stores/      # Pinia (auth, admin*, curriculum, quiz)
│   │   ├── services/    # API clients
│   │   ├── router/      # Split route modules
│   │   ├── fixtures/    # Generated catalog from CSV
│   │   └── assets/css/  # Design system
├── server/              # Fastify API
│   ├── src/routes/      # Route plugins
│   ├── src/lib/         # Domain logic
│   └── prisma/          # Schema + migrations
├── data/                # CSV catalog + question-bank JSON
├── scripts/             # Catalog build, migrations
├── plans/               # Roadmaps (foundation, upgrade_v2, super_admin, content)
├── e2e/                 # Playwright specs
└── skill/               # Brand & content guides
```

**Assessment:** Clean monorepo separation. Route modules and service layer are well factored.

### 6.2 Component reusability

**Good:** Shared `App*` components, admin `StatCard`, `DataTable`, `RoleBadge`, quiz renderer per type.

**Weak:** Some admin views embed chart logic inline; duplicate CSV export patterns.

### 6.3 Repeated code

| Pattern | Locations |
|---------|-----------|
| `requireUser()` helper | Duplicated across `me/*` route files |
| Admin `actorFromRequest()` | Duplicated in admin routes |
| localStorage + API dual-write | `adminUsers`, `adminContent`, `adminSettings`, `adminAudit` stores |
| Catalog: CSV → fixtures → DB → snapshot | Multiple sync paths |

### 6.4 Performance issues

| Issue | Risk |
|-------|------|
| Large generated catalog JSON | Mitigated by split chunks in `fixtures/demo-catalog/generated/` |
| Full lucide icon set imports | Bundle size — monitor with `vite build --analyze` |
| No CDN for media | Video loads from external URLs |
| Admin loads full user list | No server pagination on `GET /admin/users` |
| No API response caching | Catalog fetched repeatedly |

### 6.5 Security concerns

| Concern | Severity | Mitigation status |
|---------|----------|-------------------|
| Frontend-only admin guard | High if API down | API has `preRequireSuperAdmin` ✅ |
| Mock auth in dev | Medium | Disabled without API in prod README ✅ |
| JWT secret in `.env` | Medium | Documented; no secrets manager |
| CORS `origin: true` in dev | Medium | Must restrict in production |
| Super admin creds in `.env` | High | Seed only; rotate in prod |
| Impersonation feature | High | Exists in admin system routes — audit carefully |
| S3 presigned URLs | Low | Implemented in storage lib |
| No WAF / DDoS layer | Medium | Infrastructure concern |

### 6.6 Error handling

- API: Zod validation + structured `{ error, details? }` responses
- Frontend: `AppToast`, auth store `error` ref, try/catch in services
- **Gap:** No global error boundary; Sentry stub not connected
- **Gap:** Network failures sometimes fall back silently to localStorage

### 6.7 Tests

| Suite | Files | Coverage |
|-------|-------|----------|
| Server Vitest | `auth.routes.test.ts`, `admin-users.routes.test.ts`, `quiz-attempts.routes.test.ts` | Critical paths only |
| App Vitest | `auth.test.ts`, `quiz.test.ts`, `curriculum.test.ts` | Store-level |
| Playwright E2E | `login`, `student`, `admin`, `security` specs | Not in CI |
| Coverage gates | None | — |

---

## 7. Educational Features

### 7.1 Content supported

| Type | Support |
|------|---------|
| **Subjects** | 23 subjects, grades 1–12 (`skill/edunor_subjects_grades.md`) |
| **Courses** | Per stage/grade/track/term |
| **Chapters** | Ordered units |
| **Lessons** | `video`, text `content`, `keyPoints`, duration |
| **Quizzes** | Linked to subjects/lessons |
| **Question bank** | JSON files in `data/question-bank/` |

### 7.2 Feature matrix

| Feature | Status |
|---------|--------|
| Lessons | ✅ |
| Quizzes | ✅ (13 types defined; UI covers most) |
| Assignments / homework | ❌ |
| Analytics (student) | ⚠️ Basic via stats/progress |
| Recommendations | ❌ |
| Progress tracking | ✅ API + partial UI |
| Teacher dashboard | ❌ |
| Student dashboard | ✅ |
| Admin dashboard | ✅ (partial mock data) |
| Content authoring | ⚠️ Admin CRUD; no rich editor/uploads |
| Arabic | ✅ Primary UI |
| English | ⚠️ Subject names + font support; no UI i18n |
| Multimedia | ⚠️ External `videoUrl` only; HLS support in player |
| Certificates | ✅ |
| Gamification | ✅ points, streaks, badges, leaderboard |
| Study plan | ✅ API |
| Notes | ✅ Per-lesson notes |
| Nagwa question format | ✅ Import/projection docs exist |

---

## 8. Data and Analytics

### 8.1 Data collected

| Data | Storage |
|------|---------|
| User profile (name, email, phone, stage, grade, track) | `User` |
| Auth sessions | `RefreshToken` |
| Login attempts | `LoginAttempt` |
| Lesson progress | `LessonProgress` |
| Quiz attempts & answers | `QuizAttempt`, `QuizAttemptAnswer` |
| Gamification | `UserStats` |
| Certificates | `Certificate` |
| Notes & bookmarks | `UserNote`, `UserBookmark` |
| Notifications | `Notification` |
| Audit events | `AuditLog` |
| Platform settings | `Setting`, `AdminSnapshot` |
| Learner export CSV | `data/csv/private/learners_export.csv` on register (git-ignored) |

### 8.2 Metrics tracked

| Metric | Where |
|--------|-------|
| Lesson completion | `LessonProgress.status` |
| Quiz scores | `QuizAttempt.percentage`, `passed` |
| Points / streaks / badges | `UserStats` |
| Weekly leaderboard | `UserStats.weeklyPoints` by grade |
| Admin audit actions | `AuditLog` |

### 8.3 Dashboards & reports

| Dashboard | Data source |
|-----------|-------------|
| Student dashboard | API + fixtures |
| Admin analytics | **Mostly mock** (`seededSeries`) + local user counts |
| Leaderboard | ✅ Real API |

### 8.4 Teacher/admin student progress visibility

- **Super admin:** Can see users; no dedicated per-student learning analytics UI
- **Teacher:** No interface
- **API:** Progress is per-user only (`/me/progress`); no `/admin/students/:id/progress`

### 8.5 Learning analytics & recommendations

- No ML or rule-based recommendation engine
- Study plan endpoint exists (`/me/study-plan`) — logic in `server/src/lib/study-plan.ts`
- No cohort/funnel analytics in production UI

---

## 9. Current Pain Points

### Top 10 problems

| # | Problem | Primary victim |
|---|---------|----------------|
| 1 | **Split source of truth** (CSV, fixtures, localStorage, DB, snapshots) | Developers |
| 2 | **GitHub Pages frontend without production API** | Users |
| 3 | **Admin analytics mock data** | Product / admins |
| 4 | **No teacher workflow** | Product growth |
| 5 | **Incomplete test + CI coverage** | Developers |
| 6 | **No i18n infrastructure** | Product / EN users |
| 7 | **Content authoring limitations** (no uploads, weak editor) | Content team |
| 8 | **Hybrid mock/API admin stores** | Developers / admins |
| 9 | **Empty OpenAPI export** | Developers / integrators |
| 10 | **Mobile admin UX + incomplete PWA offline** | Mobile users |

### Impact matrix

| Stakeholder | Top pains |
|-------------|-----------|
| **Users** | Backend not bundled with Pages deploy; long onboarding; weak offline |
| **Developers** | Dual data paths; incomplete docs; low test coverage |
| **Business / product** | No teacher scale model; no billing; analytics not trustworthy |

---

## 10. Improvement Opportunities

### 10.1 Quick wins (1 week)

1. Export and commit **OpenAPI spec**; enable docs in staging
2. Remove or gate `/design-system` behind `import.meta.env.DEV`
3. Wire **admin user list** to API only when `VITE_API_BASE_URL` set; show banner in mock mode
4. Add **pagination** to admin users API + table
5. Run **Lighthouse + axe** on top 5 pages; fix critical a11y issues
6. Document **production deploy** (API + DB + env vars) in README
7. Add **Vitest to CI** alongside db-smoke
8. Display **“demo data”** labels on mock analytics charts

### 10.2 One-month improvements

1. Complete **U1/U2 hardening**: single DB source of truth, drop admin localStorage writes
2. **Teacher MVP**: read-only class progress (even if single-class)
3. **Real admin analytics** from `QuizAttempt`, `LessonProgress`, `User` aggregates
4. **Media upload** via S3 presigned URLs in lesson admin
5. **vue-i18n** scaffold with AR + EN for shell/nav/auth
6. **E2E in CI** against docker-compose staging
7. **Sentry** frontend + backend
8. **Student global search** across lessons/quizzes

### 10.3 Major features (3–6 months)

| Feature | Phase ref |
|---------|-----------|
| Full quiz engine parity + anti-cheat | U3 |
| Rich content authoring + versioning | U4 |
| Assignments + grading workflow | U5 |
| Teacher/class/section model | U5 |
| AI study recommendations (optional) | New |
| PWA offline lessons | U10 |
| Billing / subscriptions | New |
| Parent progress reports | New |
| WCAG 2.1 AA certification | U9 |
| Full observability (metrics, backups, staging/prod) | U8 |

### 10.4 Remove or simplify

| Item | Reason |
|------|--------|
| `AdminSnapshot` JSON blobs (after normalization) | Replace with relational APIs |
| Mock auth path in production builds | Fail fast if no API |
| Duplicate curriculum completion in localStorage | Single API source |
| `AdminPage.vue` (unrouted legacy) | Dead code |
| Exposed design-system route in prod | Confuses users |
| Client-side quiz scoring-only paths | Already moving server-side |

---

## 11. Required Assets

### 11.1 Live URL

| Environment | URL | Status |
|-------------|-----|--------|
| GitHub Pages (frontend) | `https://eslammohamed-1.github.io/Edu_Nor/` | Deploy workflow exists — verify in GitHub Settings |
| Production API | Not documented in repo | **Missing** |
| Marketing domain | `edunor.com` (referenced in settings) | **Unverified** |
| Local staging | `http://localhost:8080` + `http://localhost:3001` | Docker Compose |

### 11.2 Repository

- **GitHub:** `git@github.com:eslammohamed-1/Edu_Nor.git`
- **Monorepo:** `app/` + `server/` + `data/` + `plans/`

### 11.3 Tech stack summary

See **Section 5**.

### 11.4 Database schema (summary)

**Core entities:** `User`, `UserStats`, `RefreshToken`, `LessonProgress`, `Quiz`, `QuizQuestion`, `QuizQuestionOption`, `QuizAttempt`, `QuizAttemptAnswer`, `Certificate`, `Subject`, `Course`, `Chapter`, `Lesson`, `Notification`, `UserNote`, `UserBookmark`, `AuditLog`, `Setting`, `AdminSnapshot`, `Permission`, `RolePermission`

Full schema: `server/prisma/schema.prisma`

### 11.5 API documentation

- Enable: `ENABLE_API_DOCS=true` in `server/.env`
- UI: `http://localhost:3001/documentation`
- Export: `npm run docs:export --prefix server` → `server/openapi.json`
- Client types: `npm run gen:api` → `app/src/types/api.ts`

### 11.6 User roles & permissions

| Role | Permissions |
|------|-------------|
| `student` | Own data only |
| `teacher` | `content:read/write`, `analytics:read` (defaults) |
| `admin` | Full admin permissions except super_admin bypass |
| `super_admin` | All permissions; `/admin/*` |

### 11.7 Current roadmap

| Plan | Location | Focus |
|------|----------|-------|
| Foundation P1–P9 | `plans/foundation/master_plan.md` | UI MVP ✅ largely done |
| Super Admin SA1–SA8 | `plans/super_admin/master_plan.md` | Admin console |
| Upgrade V2 U1–U10 | `plans/upgrade_v2/master_plan.md` | Production hardening |
| Content CP1–CP6 | `plans/content_plan/master_plan.md` | Question engine |
| Production readiness | `plans/production/production_readiness_plan.md` | Go-live checklist |

### 11.8 Known bugs / technical debt

| Item | Source |
|------|--------|
| `openapi.json` empty paths | Repo state |
| Admin stores dual-write localStorage/API | Code inspection |
| Experts analysis notes some quiz types “unprogrammed” — **partially resolved**; renderers now exist for 12/13 | Compare `QuizQuestion.vue` vs `PlaceholderRenderer` |
| TypeScript `~6.0.3` in app package — verify compiler compatibility | `app/package.json` |
| Curriculum store still hydrates completion from localStorage | `curriculum.test.ts` |
| Production readiness doc still says “Mock only” — **partially outdated** (API exists) | `production_readiness_plan.md` |

### 11.9 Design files

| Asset | Location |
|-------|----------|
| Brand guide | `skill/edunor_brand_guide.md` |
| Social media guide | `skill/edunor_social_media_guide.md` |
| Presentations guide | `skill/edunor_presentations_guide.md` |
| Figma | **Not found in repository** |

---

## 12. Final Output

### 12.1 Prioritized issues

#### P0 — Critical (block production)

| ID | Issue |
|----|-------|
| P0-1 | Deploy production API + Postgres + configure `VITE_API_BASE_URL` on Pages |
| P0-2 | Eliminate admin critical data in localStorage |
| P0-3 | Restrict CORS, enable `COOKIE_SECURE`, rotate secrets |
| P0-4 | Add API integration tests to CI |

#### P1 — High (hurt users/admins now)

| ID | Issue |
|----|-------|
| P1-1 | Replace mock admin analytics with DB queries |
| P1-2 | Unified catalog pipeline (DB as source of truth) |
| P1-3 | Mobile admin table responsiveness |
| P1-4 | Complete OpenAPI export + client codegen in CI |
| P1-5 | Error monitoring (Sentry) |

#### P2 — Medium (scale & quality)

| ID | Issue |
|----|-------|
| P2-1 | vue-i18n EN/AR |
| P2-2 | Teacher role MVP |
| P2-3 | Media upload for lessons |
| P2-4 | PWA offline caching for lessons |
| P2-5 | Global student search |

#### P3 — Low (polish)

| ID | Issue |
|----|-------|
| P3-1 | Remove design-system from prod routes |
| P3-2 | Legal pages (privacy, terms) |
| P3-3 | Help center |
| P3-4 | Bundle size optimization |

---

### 12.2 Suggested roadmap

```mermaid
gantt
    title EduNor Suggested 6-Month Roadmap
    dateFormat  YYYY-MM-DD
    section Foundation
    Production API deploy           :2026-07-15, 14d
    CI tests + OpenAPI              :2026-07-15, 10d
    section Core Product
    DB-only catalog + admin sync    :2026-08-01, 21d
    Real analytics dashboard        :2026-08-15, 14d
    Media uploads + lesson editor   :2026-09-01, 21d
    section Growth
    Teacher MVP + class model       :2026-09-15, 28d
    i18n EN + a11y sprint           :2026-10-01, 21d
    section Scale
    PWA offline + push              :2026-10-15, 21d
    Observability + backups         :2026-11-01, 14d
    Billing pilot                   :2026-11-15, 28d
```

**Recommended sequence:** U1 → U2 → U7 (parallel) → U3 → U4 → U5 → U6 → U8 → U9 → U10

---

### 12.3 Technical recommendations

1. **Single source of truth:** PostgreSQL for users, catalog, quizzes, settings; deprecate `AdminSnapshot` after migration.
2. **API-first admin:** Remove localStorage writes from all `admin*` Pinia stores.
3. **OpenAPI-first:** Regenerate `openapi.json` on every API PR; use `app/src/types/api.ts` codegen.
4. **CI pipeline:** lint → typecheck → vitest (app+server) → playwright (compose) → build → deploy.
5. **Secrets:** Use GitHub Environments + hosted secrets manager for JWT, Resend, S3, super admin seed.
6. **CDN + object storage:** Serve videos/PDFs from R2/CloudFront; stop hotlink-only `videoUrl`.
7. **Pagination & indexes:** Admin lists, audit log search, notification history.
8. **Graceful degradation:** Show explicit offline/demo mode banner — never silent mock fallback.

---

### 12.4 UI/UX recommendations

1. **Onboarding:** Combine registration + onboarding into fewer steps; allow “explore first” path.
2. **Progress affordances:** Consistent completion chips on all lesson cards (dashboard + catalog).
3. **Quiz UX:** Inline “Start quiz” from lesson footer; review screen with explanations.
4. **Admin:** Label mock charts; add date-range filters wired to real endpoints.
5. **Mobile:** Card-based admin tables below 768px; sticky quiz navigation on small screens.
6. **Dark mode:** Either complete token rollout or remove toggle until ready.
7. **Accessibility:** Add axe to CI; audit modals, tables, and quiz keyboard flows.
8. **Trust:** Add privacy/terms, support contact, and verified certificate branding.

---

### 12.5 Feature recommendations

| Priority | Feature | Rationale |
|----------|---------|-----------|
| 1 | Production hosting stack | Unblocks all real users |
| 2 | Teacher + classroom | Required for B2B school sales |
| 3 | Real analytics | Content investment decisions |
| 4 | Assignments | Closes loop beyond self-serve quizzes |
| 5 | Recommendations | Increases session depth |
| 6 | Parent weekly email | Retention for K–6 |
| 7 | AI tutor (optional) | Differentiation — after core stability |
| 8 | Payments | Monetization |

---

### 12.6 Risks and dependencies

| Risk | Likelihood | Impact | Mitigation |
|------|------------|--------|------------|
| API not deployed with Pages | High | App unusable | Deploy API; env-configure Pages |
| Data sync bugs between snapshot/DB | Medium | Content loss | Single write path + migrations |
| Quiz scoring discrepancies | Medium | Student trust | Server-side scoring only (mostly done) |
| Security incident on super_admin | Medium | Critical | Mandatory 2FA, IP allowlist, audit alerts |
| Scope creep (13 question types) | High | Delays | Phase types by usage analytics |
| Weak network users churn | Medium | Market fit | PWA offline (U10) |
| Legal/compliance (child data) | Medium | Regulatory | Privacy policy, parental consent flow |

**Dependencies:**
- PostgreSQL hosting (Neon/Supabase/RDS)
- S3-compatible storage for media
- Email provider (Resend configured)
- Domain + TLS for `edunor.com`
- GitHub Pages custom domain OR move frontend to Cloudflare Pages with API proxy

---

### 12.7 Questions needing clarification

1. **Is “EduTor” a rebrand of EduNor**, or a separate product that should fork this codebase?
2. **What is the target launch date** and first market (Egypt only vs MENA)?
3. **Is there a live API deployment** planned (Railway, Fly.io, VPS, AWS)?
4. **Monetization model:** Freemium, school licenses, subscription per student?
5. **Teacher workflow:** Will teachers create content or only moderators/super admins?
6. **Content source:** Nagwa import, proprietary authoring, or both?
7. **Is `edunor.com` owned** and ready for DNS?
8. **Figma / design files:** Exist outside repo?
9. **AI features:** Desired for v1 (tutor, auto-grading FRQ, recommendations)?
10. **Compliance:** COPPA/GDPR-like requirements for minors?
11. **Video hosting:** YouTube only vs self-hosted HLS?
12. **Arabic-only launch** or bilingual from day one?

---

## Appendix A — Page × Role Access Matrix

| Page | Guest | Student | Teacher | Admin | Super Admin |
|------|-------|---------|---------|-------|-------------|
| Home, Subjects, Lessons | ✅ | ✅ | ✅ | ✅ | ✅ |
| Quiz | ✅ | ✅ | ✅ | ✅ | ✅ |
| Register/Login | ✅ | — | — | — | — |
| Dashboard, Profile, Notes | — | ✅ | — | — | ✅ |
| Admin console | — | — | — | — | ✅ |

---

## Appendix B — Quiz Question Types

| Type | Arabic | Renderer |
|------|--------|----------|
| mcq | اختيار من متعدد | ChoicesRenderer |
| mrq | إجابات متعددة | ChoicesRenderer |
| opinion | استطلاع رأي | ChoicesRenderer |
| ordering | ترتيب | OrderingRenderer |
| matching | توصيل | MatchingRenderer |
| gap | إكمال الفراغات | GapRenderer |
| string | إجابة قصيرة | TextRenderer |
| frq | إجابة حرة | TextRenderer |
| input | إدخال رقمي | InputRenderer |
| counting | عدّ | InputRenderer |
| puzzle | لغز صور | PuzzleRenderer |
| gmrq | مجموعات اختيارات | GroupedMrqRenderer |
| multipart | متعدد الأجزاء | MultipartRenderer |
| unknown | — | PlaceholderRenderer |

---

## Appendix C — Key file references

| Topic | Path |
|-------|------|
| Router | `app/src/router/index.ts` |
| Prisma schema | `server/prisma/schema.prisma` |
| Server entry | `server/src/index.ts` |
| Brand / design | `skill/edunor_brand_guide.md` |
| Upgrade roadmap | `plans/upgrade_v2/master_plan.md` |
| Deploy workflow | `.github/workflows/deploy.yml` |
| Staging compose | `docker-compose.staging.yml` |

---

*End of audit report. Generated from static codebase analysis on July 8, 2026.*

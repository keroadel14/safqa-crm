# ORVEX CRM (repository: `safqa-crm`)

Multi-tenant sales CRM for Arabic/English teams: lead capture with round-robin routing → qualification → conversion to company / contact / deal → Kanban pipeline → quotes with VAT, approvals and PDF export, tasks and activities, a KPI dashboard, real-time notifications and an admin area.

**Stack:** ASP.NET Core 8 (Clean Architecture, MediatR, FluentValidation, EF Core + PostgreSQL, Identity, SignalR, QuestPDF) · React 18 + TypeScript + Vite + Tailwind + TanStack Query + i18next · Arabic (RTL) / English (LTR) · light / dark.

![Dashboard](docs/screenshots/dashboard-light.png)

> ⚠️ **One required step after pulling this version:** the model gained foreign keys, indexes and quote-rejection columns that are not in a migration yet (the tooling that generates migrations could not run where this version was written).
> ```bash
> dotnet tool install --global dotnet-ef --version 8.0.8
> dotnet ef migrations add Phase2 -p src/Safqa.Infrastructure -s src/Safqa.Infrastructure -o Persistence/Migrations
> dotnet build && dotnet test
> ```
> Commit the generated files. Details and the existing-database path: [docs/DATABASE.md](docs/DATABASE.md). The honest verification status of everything is in [docs/FINAL-REMEDIATION-REPORT.md](docs/FINAL-REMEDIATION-REPORT.md).

## Features
- **Leads:** create, list/filter by status with live counts, status workflow (a reason is required to disqualify), CSV export (manager/admin), public web-form capture (origin allow-list, honeypot, rate limit).
- **Routing:** round-robin by source/team rule over active reps; concurrency-safe (per-organisation advisory lock). Rules are managed in *Settings → Routing rules*.
- **Conversion:** lead → company + contact + deal in one transaction; merging only into records of the same organisation.
- **Deals:** Kanban board (drag & drop + mobile selector), optimistic concurrency on stage moves, lost reasons, activity timeline.
- **Quotes:** server-side maths (discount, VAT, rounding); prices/VAT of product lines come from the catalogue, never from the request; discount above the creator's limit → *pending approval*; **Approvals** screen for managers/admins (approve, or reject with a reason; nobody decides on their own quote except an admin; an approver's own discount limit applies); Arabic/English PDF.
- **Products:** management screen for managers/admins (create, edit, deactivate, search, paging). Issued quotes keep their price snapshot.
- **Tasks & Activities:** open/done/cancelled tasks with due dates and links to a lead or deal; call/meeting/e-mail/WhatsApp/note log. Logging contact updates a lead's first-contact time and a deal's last activity; task dates drive the "stalled deals" counter.
- **Dashboard:** total leads / deals / revenue / conversion with change vs the previous 30 days and 6-month trends, revenue forecast, lead sources, recent activities, upcoming tasks, attention counters — all computed from real rows and scoped to what the user may see.
- **Admin:** users, teams (create/rename/assign manager/delete), pipeline stages, routing rules, tenant-scoped audit log.
- **Auth:** JWT access token (in memory) + rotating refresh token in an **HttpOnly SameSite=Strict cookie**; secure e-mail password reset; account lockout; optional **Google / GitHub sign-in** for existing users.
- **Not built (shown disabled as "Soon"):** Contacts, Companies, Calendar and Reports pages — the entities exist, the screens/endpoints do not.

## Quick start (local development)
Prerequisites: [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0), [Node 24](https://nodejs.org), PostgreSQL 16 (Docker or a local install).
```bash
cp .env.example .env     # set POSTGRES_PASSWORD=safqa_dev for local development
docker compose up -d db  # PostgreSQL 16 bound to 127.0.0.1  (or use your own server + ConnectionStrings__Default)
dotnet run --project src/Safqa.API            # http://localhost:5000, Swagger at /swagger (Development only)
cd frontend && npm ci && npm run dev          # http://localhost:5173 (proxies /api and /hubs)
```
In `Development` the API applies the EF migrations, seeds **public demo accounts** and writes password-reset e-mails to `src/Safqa.API/dev-outbox/`:

| Role | E-mail | Password |
|---|---|---|
| Admin | admin@orvex.test | `Orvex@Admin2026!` |
| Manager | manager@orvex.test | `Orvex@Manager2026!` |
| Rep | ahmed@orvex.test / sarah@orvex.test | `Orvex@Rep2026!` |

Upgrading from the old `@safqa.com` demo accounts? The demo data is created only once, so reset the local database first: `docker compose down -v && docker compose up -d db`.

Demo seeding is refused outside Development (the API stops at startup). On an empty production database set `SEED_ADMIN_EMAIL` + `SEED_ADMIN_PASSWORD` for the first administrator.

## Configuration (environment variables; never commit values)
| Variable | Purpose |
|---|---|
| `ConnectionStrings__Default` | PostgreSQL connection (required; weak/default passwords are rejected outside Development) |
| `Jwt__Key` | ≥ 32 random bytes (`openssl rand -base64 48`); placeholders rejected outside Development |
| `Jwt__Issuer`, `Jwt__Audience` | token validation (defaults `safqa`, `safqa-web`) |
| `Cors__Origins__0..n` | explicit browser origins (no wildcards; https outside localhost) |
| `PublicCapture__AllowedOrigins__0..n` | websites allowed to post to `/leads/public-capture` |
| `App__FrontendBaseUrl` | base URL for reset links and social-login redirects |
| `Email__Provider` (`none`/`smtp`/`file`) + `Email__Host/Port/User/Password/From/UseSsl` | outgoing mail (`file` = Development only). With `none` the reset endpoint still answers generically but nothing is sent. |
| `Auth__Google__ClientId/ClientSecret`, `Auth__GitHub__ClientId/ClientSecret` | optional social sign-in (both values or neither) |
| `ForwardedHeaders__KnownNetworks__0` / `__KnownProxies__0` / `__TrustAllProxies` | proxies whose `X-Forwarded-*` is trusted (see [deployment](docs/DEPLOYMENT.md)) |
| `DataProtection__KeysPath` | persistent folder for reset-token keys (mount a volume) |
| `Seed__Demo`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | demo data (Development only) / first admin |
| `Database__AllowEnsureCreated` | only for throw-away databases without migrations (default false outside Development) |
| `Swagger__Enabled` | expose Swagger outside Development (default false) |

The API fails fast on missing/weak security configuration. Full list for Docker Compose: `.env.example`.

## Tests
```bash
# backend (xUnit). PostgreSQL tests + HTTP integration tests are skipped unless this variable is set:
export TEST_POSTGRES_CONNECTION="Host=localhost;Username=postgres;Password=postgres;Database=postgres"
dotnet test Safqa.sln

# frontend
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
npx playwright install --with-deps chromium && npm run e2e      # browser tests against the dev server with a mocked API
```
What is covered and what is not: [docs/TESTING.md](docs/TESTING.md). CI: `.github/workflows/ci.yml` (backend build/tests on PostgreSQL, migration-sync check, NuGet audit, frontend typecheck/lint/tests/build/audit, Playwright, secret scan, Docker image builds).

## Docker
```bash
cp .env.example .env                              # fill JWT_KEY, POSTGRES_PASSWORD, ...
docker compose --profile full up -d --build       # web :3000 (nginx-unprivileged), api :5000
```
Containers run as non-root. For a local demo set `ASPNETCORE_ENVIRONMENT=Development` and `SEED_DEMO=true` in `.env`.

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [API endpoints](docs/API-ENDPOINTS.md) · [Database & migrations](docs/DATABASE.md) · [Deployment](docs/DEPLOYMENT.md) · [Testing](docs/TESTING.md) · [Secret rotation](docs/SECRET-ROTATION.md) · [Interview guide](docs/INTERVIEW-GUIDE.md) · [**Final remediation report**](docs/FINAL-REMEDIATION-REPORT.md)

## Screenshots
Generated from the real UI with a mocked API (numbers are sample data) by `SCREENSHOTS=1 npx playwright test screenshots`.

| | | |
|---|---|---|
| ![Login](docs/screenshots/login.png) | ![Leads](docs/screenshots/leads.png) | ![Deals](docs/screenshots/deals.png) |
| ![Approvals](docs/screenshots/approvals.png) | ![Tasks](docs/screenshots/tasks.png) | ![Products](docs/screenshots/products.png) |
| ![Dark](docs/screenshots/dashboard-dark.png) | ![Arabic RTL](docs/screenshots/dashboard-arabic-rtl.png) | ![Mobile](docs/screenshots/mobile-dashboard.png) |
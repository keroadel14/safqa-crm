# Safqa (صفقة) CRM

A multi-tenant sales CRM for Arabic/English teams: lead capture and round-robin routing → qualification → conversion to company/contact/deal → Kanban pipeline → quotes with VAT and PDF export, plus real-time notifications and an admin area.

**Stack:** ASP.NET Core 8 (Clean Architecture, MediatR, FluentValidation, EF Core + PostgreSQL, ASP.NET Core Identity, SignalR, QuestPDF) · React 18 + TypeScript + Vite + Tailwind + TanStack Query + i18next · Arabic (RTL) / English (LTR) · light / dark.

> **Status:** security remediation in progress — see [`docs/REMEDIATION-REPORT.md`](docs/REMEDIATION-REPORT.md) for what is verified and what is not. Rotate any credential that was ever committed: [`docs/SECRET-ROTATION.md`](docs/SECRET-ROTATION.md).

## Features (as implemented)
- Leads: create, list/filter/search, status workflow (unqualified requires a reason), CSV export (manager/admin), public web-form capture endpoint (origin allow-list, honeypot, rate limit).
- Round-robin routing by source/team rule, active reps only; concurrency-safe (see architecture).
- Lead → company + contact + deal conversion in one transaction (merge into existing records of the same organisation).
- Deal pipeline board (drag & drop + mobile selector), optimistic concurrency on stage moves, lost-reason, activity timeline.
- Quotes: server-side calculation (discount, VAT, rounding), catalogue prices enforced server-side, discount-limit approval flag, Arabic/English PDF.
- Dashboard (overdue tasks, uncontacted leads, forecast), global search (Ctrl/⌘ K), SignalR notifications (per-user and per-organisation groups).
- Admin: users, teams, pipeline stages, routing rules (API only), tenant-scoped audit log.
- Auth: JWT access tokens + rotating refresh tokens, lockout, secure e-mail password reset.

**Not implemented / known gaps:** UI for approving quotes and managing routing rules/products, true multi-tenant onboarding (public capture is bound to the default organisation), EF migrations (see below), HttpOnly-cookie sessions (tokens are kept in `localStorage`), screenshots. Full list in the remediation report.

## Quick start (local development)
Prerequisites: [.NET 8 SDK](https://dotnet.microsoft.com/download/dotnet/8.0), [Node 20+](https://nodejs.org), Docker.
```bash
cp .env.example .env && echo "set POSTGRES_PASSWORD=safqa_dev in .env (matches appsettings.Development.json)"
docker compose up -d db                      # PostgreSQL 16 (bound to 127.0.0.1)
dotnet run --project src/Safqa.API           # http://localhost:5000, Swagger at /swagger (Development only)
cd frontend && npm ci && npm run dev         # http://localhost:5173 (proxies /api and /hubs)
```
In `Development` the API uses a dev-only JWT key, creates the schema, and seeds **public demo accounts**
(`admin@safqa.com` / `Safqa@Admin2026!`, `manager@safqa.com` / `Safqa@Manager2026!`, `ahmed@safqa.com` / `Safqa@Rep2026!`).
Demo seeding is refused in every other environment. Password-reset e-mails are written to `src/Safqa.API/dev-outbox/` instead of being sent.

## Configuration (environment variables; never commit values)
| Variable | Purpose |
|---|---|
| `ConnectionStrings__Default` | PostgreSQL connection string (required) |
| `Jwt__Key` | ≥ 32 random bytes (`openssl rand -base64 48`); placeholders are rejected outside Development |
| `Jwt__Issuer`, `Jwt__Audience` | token validation (defaults `safqa`, `safqa-web`) |
| `Cors__Origins__0..n` | explicit browser origins (no wildcards; https outside localhost) |
| `PublicCapture__AllowedOrigins__0..n` | websites allowed to post to `/leads/public-capture` |
| `App__FrontendBaseUrl` | base URL used in password-reset links |
| `Email__Provider` (`none`/`smtp`/`file`) + `Email__Host/Port/User/Password/From/UseSsl` | outgoing mail |
| `DataProtection__KeysPath` | persistent folder for reset-token keys (mount a volume) |
| `Seed__Demo` | demo data, **Development only** |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | first administrator on an empty non-demo database |
| `Database__AllowEnsureCreated` | allow `EnsureCreated` when no migrations exist (default false outside Development) |
| `ForwardedHeaders__KnownNetworks__0` / `KnownProxies__0` | proxies whose `X-Forwarded-*` is trusted (CIDR); `TrustAllProxies=true` is an explicit opt-in |
| `Swagger__Enabled` | expose Swagger outside Development (default false) |

The API refuses to start with missing/weak security configuration. `.env.example` lists the same values for Docker Compose.

## Docker
```bash
cp .env.example .env     # fill JWT_KEY etc.
docker compose --profile full up -d --build     # web :3000, api :5000
```
For a local demo with seed data set `ASPNETCORE_ENVIRONMENT=Development` and `SEED_DEMO=true` in `.env`.
Images run as non-root; the web image is `nginx-unprivileged` on port 8080.

## Database
There are **no EF Core migrations committed yet** (the schema was created with `EnsureCreated`, which never alters existing tables).
- Existing database from the old version: run [`docs/sql/001_upgrade_existing_database.sql`](docs/sql/001_upgrade_existing_database.sql).
- Create real migrations before production: `dotnet tool install -g dotnet-ef && dotnet ef migrations add Initial -p src/Safqa.Infrastructure -s src/Safqa.API`, then set `Database__AllowEnsureCreated=false`.

## Tests & CI
```bash
dotnet test                                         # xUnit; PostgreSQL tests are skipped unless TEST_POSTGRES_CONNECTION is set
TEST_POSTGRES_CONNECTION="Host=localhost;Username=postgres;Password=postgres;Database=postgres" dotnet test
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
```
GitHub Actions (`.github/workflows/ci.yml`): backend build + tests against a PostgreSQL service, NuGet vulnerability check, frontend typecheck/lint/tests/build/audit, secret scan, Docker image builds.

## Deployment notes
- **Vercel (frontend) + Back4App (API):** `frontend/vercel.json` rewrites `/api/*` and `/hubs/*` to the API. Vercel rewrites do not proxy WebSockets, so SignalR falls back to long-polling/SSE there; for true WebSockets point the client at the API origin and list it in `Cors__Origins__*`.
- TLS is terminated by the platform; the API sends HSTS outside Development. Keep the API port private behind that proxy.
- Persist `DataProtection__KeysPath`, otherwise password-reset links stop working after each restart.

## Documentation
[Architecture](docs/ARCHITECTURE.md) · [API endpoint inventory](docs/API-ENDPOINTS.md) · [Interview guide](docs/INTERVIEW-GUIDE.md) · [Remediation report](docs/REMEDIATION-REPORT.md) · [Secret rotation](docs/SECRET-ROTATION.md)

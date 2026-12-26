# ORVEX CRM (safqa-crm) — Final remediation report

**Read this first.** Two environments produced this project, and the status of every item depends on which one could check it:

* **This delivery's environment** could build, test and browser-test the **frontend** (Node 22, headless Chromium) but could **not** restore NuGet packages (`error NU1301: Unable to load the service index for source https://api.nuget.org/v3/index.json`) and has **no Docker** (`docker: command not found`). Therefore **none of the C# written in this round was compiled or run**.
* **The owner's machine** (reported in earlier rounds of this conversation) built the *previous* version, ran its 51 xUnit tests including two PostgreSQL tests, applied the `InitialCreate` migration to PostgreSQL 16, and saw GitHub Actions (backend, frontend, secrets-scan, docker) all green.

Status words: **FIXED AND VERIFIED** (a test/command was actually executed and passed) · **FIXED BUT NOT VERIFIED** (code written, not executed) · **BLOCKED BY EXTERNAL REQUIREMENTS** · **NOT FIXED**. "Verified (owner)" = executed by the owner in an earlier round, on code that has not changed since.

## 0. Do these first
1. `dotnet ef migrations add Phase2 -p src/Safqa.Infrastructure -s src/Safqa.Infrastructure -o Persistence/Migrations` (see [DATABASE.md](DATABASE.md)) — the model has changes no migration contains yet.
2. `dotnet build Safqa.sln && dotnet test Safqa.sln` once without and once with `TEST_POSTGRES_CONNECTION`. Expect that the new, never-compiled C# may need small fixes (using directives, typos); send the compiler output and they are quick to fix.
3. **Rotate the Neon database password and the JWT key** that were committed to the public repository (SECRET-ROTATION.md). Deleting them from Git history does not make them safe.

## 1. Verification actually performed in this delivery
| Command (run in `frontend/` unless noted) | Result |
|---|---|
| `npm ci` | installed from the lockfile |
| `npx tsc --noEmit` | no errors |
| `npm run lint` (ESLint 9, react-hooks) | no findings |
| `npx vitest run` | **5 files, 41 tests passed** |
| `npm run build` (tsc + vite) | built |
| `npm audit --omit=dev` | **0 vulnerabilities** (axios, react-router, i18next upgraded) |
| `npx playwright test` (Chromium 13x via `@sparticuz/chromium`, Vite dev server, mocked API) | **18 passed**, 1 skipped (screenshot generator, needs `SCREENSHOTS=1`) |
| `SCREENSHOTS=1 npx playwright test screenshots` | 13 images written to `docs/screenshots` |
| `dotnet restore Safqa.sln` (repo root) | **FAILED**: NU1301 (network) — so no backend build/test here |
| `docker …` | **not available** |

## 2. Issues and their status
### Security & authentication
| # | Issue | Status |
|---|---|---|
| 1 | Live database password and JWT key committed to a public repo; fallback JWT key in code | Removed from the tree; history replaced by a single commit by the owner; gitleaks green in CI (owner). **Rotation: BLOCKED BY EXTERNAL REQUIREMENTS** (owner must do it) |
| 2 | `reset-password` changed any account's password from an e-mail alone | FIXED AND VERIFIED (owner: 9 password-reset tests with the real Identity token provider) |
| 3 | JWT/DB/CORS/e-mail configuration not validated at startup; weak DB passwords accepted | FIXED AND VERIFIED (owner: `StartupValidationTests`) |
| 4 | Demo accounts seeded on every start with a known admin password | FIXED BUT NOT VERIFIED (startup refuses `Seed:Demo` outside Development; covered only by the unrun HTTP integration test) |
| 5 | Wildcard CORS, always-on Swagger, no security headers, trivial health check | FIXED BUT NOT VERIFIED (headers/health asserted in the unrun integration test) |
| 6 | `X-Forwarded-For` trusted from anyone (rate-limit bypass) | FIXED BUT NOT VERIFIED (explicit trusted proxies; documented opt-in `TrustAllProxies`) |
| 7 | Refresh-token rotation not atomic; reuse not handled | FIXED BUT NOT VERIFIED (conditional UPDATE, family revocation, 10 s race window; HTTP test written, unrun) |
| 8 | Access tokens outlived deactivation / password / role changes | FIXED BUT NOT VERIFIED (per-request check of active flag, security stamp, role, organisation) |
| 9 | Tokens in `localStorage` (readable by any XSS) | Frontend FIXED AND VERIFIED (access token in memory only; session restored from cookie — vitest + Playwright). Backend cookie (`HttpOnly; SameSite=Strict; Path=/api/v1/auth`, CSRF header) FIXED BUT NOT VERIFIED |
| 10 | Password-reset event broadcast to every connected user (`Clients.All`) | FIXED BUT NOT VERIFIED (event removed) |
| 11 | No logout endpoint | FIXED BUT NOT VERIFIED (`POST /auth/logout`) |
| 12 | Social sign-in requested | Implemented for Google and GitHub (existing users only, verified e-mail or linked provider id, one-time code exchange). FIXED BUT NOT VERIFIED; a real provider round trip **BLOCKED BY EXTERNAL REQUIREMENTS** (needs OAuth client credentials). Microsoft: deliberately **NOT FIXED** (see DEPLOYMENT.md) |
| 13 | Password-reset e-mail delivery | Provider abstraction (`none`/`smtp`/`file`), generic responses, rate limits: FIXED AND VERIFIED for the token logic (owner); real SMTP delivery **BLOCKED BY EXTERNAL REQUIREMENTS**. With provider `none` nothing is sent and a warning is logged (it never pretends). |

### Multi-tenancy & authorization
| # | Issue | Status |
|---|---|---|
| 14 | Audit-log endpoint returned every tenant's logs; `AuditLog` had no organisation | FIXED AND VERIFIED (owner: `TenantIsolationTests`) |
| 15 | Lead conversion could merge into another tenant's company/contact/stage | FIXED AND VERIFIED (owner) |
| 16 | Team / manager / routing-rule / owner ids not checked against the organisation | FIXED BUT NOT VERIFIED |
| 17 | Quote lines trusted client price/VAT and any product id | FIXED BUT NOT VERIFIED (no dedicated test) |
| 18 | Approver's own discount limit ignored; no rejection workflow | FIXED BUT NOT VERIFIED (unit tests written in `WorkflowTests.cs`, unrun) |
| 19 | New task/activity/overview endpoints scoped by tenant and rep ownership | FIXED BUT NOT VERIFIED (unit tests + HTTP cross-tenant test written, unrun) |
| 20 | Scattered role strings | Replaced by policies `AdminOnly` / `ManagerOrAdmin`: FIXED BUT NOT VERIFIED |
| 21 | "Managers only see their team" | **NOT FIXED**: the codebase defines no such rule (managers are organisation-wide by design); inventing one was out of scope. |
| 22 | SuperAdmin role | **Not applicable**: no such role exists. |

### Backend business logic & data
| # | Issue | Status |
|---|---|---|
| 23 | Round-robin race under concurrency | FIXED AND VERIFIED (owner: 30 concurrent leads → exactly 10/10/10 on PostgreSQL, inactive rep never assigned) with a per-organisation advisory lock |
| 24 | Duplicate deal number → HTTP 500 | FIXED BUT NOT VERIFIED (409; numbering still `COUNT+1`) |
| 25 | `EnsureCreated` in production, no migrations | `InitialCreate` FIXED AND VERIFIED (owner applied it). `Phase2` migration **not included — one command needed** (§0) |
| 26 | No foreign keys / indexes; CHECK constraints | CHECK constraints FIXED AND VERIFIED (owner: negative price rejected by PostgreSQL). Foreign keys + indexes + quote rejection columns: FIXED BUT NOT VERIFIED; SQL path in `docs/sql/002_phase2_schema_upgrade.sql` |
| 27 | Unpaged lists | Quotes, products (management), tasks, activities now paged (max 100): FIXED BUT NOT VERIFIED. Users/teams/stages/rules are small bounded lists, intentionally unpaged |
| 28 | Dashboard lacked leads/deals/revenue/conversion with change, lead sources, activities, tasks | New `GET /dashboard/overview`, `/tasks`, `/activities`: FIXED BUT NOT VERIFIED (unit tests written) |
| 29 | Unhandled exceptions not logged | FIXED BUT NOT VERIFIED |

### Frontend
| # | Issue | Status |
|---|---|---|
| 30 | Infinite skeletons on API failure; no 403/offline states; no retry | FIXED AND VERIFIED (vitest) |
| 31 | Hard-coded strings, Hijri dates in Arabic, dead "organisation" button, editable catalogue prices, silent PDF failure, `window.prompt`, unlabeled password field | FIXED AND VERIFIED (vitest + scan: no literal UI strings remain) |
| 32 | **Every keystroke in a side-panel form pulled focus back to the dialog** (only the first character could be typed) — found by the new tests | FIXED AND VERIFIED (regression test + Playwright) |
| 33 | Missing screens: quote approval/rejection, product management, routing rules, team editing, tasks, activities | Implemented and wired to the endpoints; FIXED AND VERIFIED against a mocked API (vitest + Playwright), server side FIXED BUT NOT VERIFIED |
| 34 | Visual identity | Redesigned to the supplied ORVEX design (logo, sign-in, dashboard, sidebar, light/dark, RTL): verified by screenshots |
| 35 | Responsive layout | VERIFIED: no horizontal overflow on dashboard/leads/tasks/activities/deals at 320, 375, 425, 768, 1024, 1440, 1920 px |
| 36 | Accessibility | Labels, roles, focus handling, keyboard escape improved; **no automated a11y (axe) audit was run** — NOT VERIFIED beyond that |
| 37 | Contacts, Companies, Calendar, Reports pages | **NOT FIXED / not built** (no endpoints); shown as disabled "Soon" items, never as working links |

### Tooling
| # | Item | Status |
|---|---|---|
| 38 | CI: backend build/tests on PostgreSQL, migration-sync, NuGet audit, frontend, Playwright, gitleaks, Docker builds | Previous version green (owner). This version's workflow: not executed |
| 39 | Dockerfiles non-root, compose without weak defaults, health checks | Previous images built in CI (owner); this round only added environment variables: FIXED BUT NOT VERIFIED; `docker compose config` not run |
| 40 | Real-server end-to-end tests | **NOT DONE** (no backend could run here); HTTP integration tests are written and wait for PostgreSQL |

## 3. Files and areas changed in this delivery
* **Backend (not compiled):** `Services/` (`OverviewQueries`, `ExternalAuth`, `RefreshCookie`, `Policies`), controllers (`Tasks`, `Activities`, `ExternalAuth` new; `Auth`, `Quotes`, `Dashboard`, `Leads`, `Admin`, `Deals` changed), `Program.cs`, `Contracts.cs`, `SafqaDbContext.cs` (relationships, indexes), `Entities2.cs` (quote rejection fields), csproj packages (Google auth, GitHub OAuth), appsettings.
* **Tests:** `WorkflowTests.cs`, `ApiIntegrationTests.cs`, `PasswordResetTests.cs`, `PostgresConcurrencyTests.cs`, earlier suites; frontend `src/test/*.test.tsx`, `e2e/*.spec.ts`.
* **Frontend:** new design system, `Logo`, `AuthLayout`, `Charts`, `Pager`, `LinkPicker`, pages (Dashboard, Login, Tasks, Activities, Products, QuoteApprovals, AuthCallback, Admin tabs), cookie-based `api.ts`/`auth.tsx`, i18n (+90 keys, en/ar parity test).
* **Infra/docs:** `ci.yml`, `docker-compose.yml`, `.env.example`, `.gitleaks.toml`, `docs/*`, `docs/sql/002_phase2_schema_upgrade.sql`, `docs/screenshots/*`.

## 4. Known limitations
* Social sign-in codes are in memory → single API instance; Vercel rewrites cannot proxy WebSockets (SignalR long-polls).
* Cross-tenant foreign keys are enforced in code, not by composite keys.
* Public lead capture still targets the default organisation.
* The browser tests mock the API; screenshots show sample data.
* Quote create/edit maths and product-price enforcement lack a dedicated HTTP test.

## 5. Manual actions still required
Generate and commit the Phase2 migration · compile and run the backend tests · rotate the Neon password and JWT key · set production environment variables (DEPLOYMENT.md) · register OAuth apps if social sign-in is wanted · configure SMTP if reset e-mails must be delivered · `ForwardedHeaders__TrustAllProxies=true` on Back4App (and keep the port private) · run `docker compose --profile full up --build` once.

## 6. Readiness
**NOT READY for production.** The frontend is verified; the backend's newest code, the migration and the CI changes are not.

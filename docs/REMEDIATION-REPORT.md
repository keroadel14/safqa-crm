> **Superseded by [FINAL-REMEDIATION-REPORT.md](FINAL-REMEDIATION-REPORT.md)** — kept as the history of the first remediation round.

# Safqa CRM — Remediation report (Phase 1 checkpoint)

Branch: `fix/security-remediation`. **Status: NOT READY.** Phase 1 changes are implemented; Phases 2–5 are largely not started.

## Verification honesty (read this first)
| Check | Result |
|---|---|
| Frontend `npm ci`, `tsc --noEmit`, `eslint`, `vitest` (16 tests), `vite build` | **Executed here, all passed** |
| Frontend `npm audit --omit=dev` | **Executed: 0 vulnerabilities** (after upgrading react-router-dom 7, i18next 26, `npm audit fix`). Dev-tooling advisories remain (vitest/esbuild chain) and do not ship. |
| Backend `dotnet build` / `dotnet test` (incl. the new xUnit tests) | **NOT executed.** The sandbox cannot reach `api.nuget.org` (NU1301), so none of the C# changes or C# tests were compiled or run. Treat them as unverified until `dotnet build && dotnet test` passes on your machine or in CI. |
| PostgreSQL integration tests (round-robin concurrency, CHECK constraints) | Written, **never run** (need `TEST_POSTGRES_CONNECTION`; CI provides it) |
| Docker image builds, `docker compose`, GitHub Actions run | **Not executed** (no Docker; workflow is untested) |
| Playwright E2E, screenshots, responsive checks at 320–1920px, live demo | **Not done** (no browser downloads / no running backend in the sandbox) |

## Findings (baseline) and what was changed
| # | Sev | Finding | Status |
|---|---|---|---|
| 1 | Critical | Live Neon DB credentials + JWT key committed in `appsettings.json` (commit e27e5c3, public repo) | Removed from tree; **rotation by owner required** → `docs/SECRET-ROTATION.md` |
| 2 | Critical | `POST /auth/reset-password` changed any user's password knowing only their email (unauthenticated) | Replaced by `forgot-password` + token-based `reset-password` |
| 3 | Critical | Demo seeding ran on every start in every environment with hard-coded admin password; errors swallowed | Demo only in Development; production start fails if enabled; failures stop the app |
| 4 | Critical | Hard-coded fallback JWT key in `Program.cs` | Removed; startup validation (length, placeholder markers) |
| 5 | High | `AllowAnyOrigin` CORS | Explicit validated origins; named policy for the public lead form |
| 6 | High | `/admin/audit-logs` returned all tenants' logs; `AuditLog` had no org/user | `OrganizationId`/`UserId` added and stamped; endpoint filtered; sensitive field names redacted |
| 7 | High | Lead conversion could merge into another tenant's company/contact/stage by ID | Org-scoped lookups + tests |
| 8 | High | `Clients.All` SignalR broadcast of password-reset events (+ emails) | Removed (event and frontend listener) |
| 9 | High | Refresh rotation not atomic (concurrent reuse) | Conditional UPDATE claim; reuse revokes the whole family; `POST /auth/logout` added |
| 10 | High | Access tokens survived deactivation/password/role change until expiry | `OnTokenValidated` re-checks user, active flag, security stamp, role, org |
| 11 | Medium | Quote lines trusted client price/VAT and any `ProductId` (cross-tenant) | Product lines use catalogue price/VAT, must belong to org, currency checked |
| 12 | Medium | Lead owner / team / manager IDs not checked against org | Validated server-side |
| 13 | Medium | Swagger public in production; no security headers; health check trivial; 500s not logged | Swagger dev-only/flag; headers + HSTS; `/health/live`, `/health/ready`; error logging |
| 14 | Medium | Containers ran as root; DB port exposed on all interfaces; weak compose defaults | `USER app`, DB bound to 127.0.0.1, no default JWT key |
| 16 | High | Round-robin cursor was a read-modify-write: concurrent leads could get the same rep | PostgreSQL `xmin` concurrency token on the rule + bounded retry (`CreateRoutedLeadAsync`); PG integration test written (unrun) |
| 17 | Medium | Manager approval ignored the approver's own discount limit | Enforced (admins unlimited) |
| 18 | Medium | No DB-level protection against negative money / bad percentages | CHECK constraints on quotes, quote lines, products; SQL upgrade script `docs/sql/001_…` |
| 19 | Medium | Duplicate deal number under concurrent conversion returned a 500 | Mapped to 409 `DEAL_NUMBER_CONFLICT` (numbering still `COUNT+1`; a sequence would be better) |
| 20 | Medium | Frontend: infinite skeletons on API failure, no 403/network states, hard-coded English labels, Hijri dates in Arabic, dead "organisation" button, price editable on catalogue lines, unreported PDF download failure, `window.prompt` for reasons, label wrapping the "forgot password" button (password field unlabeled) | Shared `ErrorState/EmptyState/OfflineBanner`, translated enums/labels, Gregorian dates, read-only catalogue prices, dialog for the reason, label fixed (found by a test) |
| 21 | Medium | Vulnerable frontend dependencies (react-router open redirects, i18next, ws) | Upgraded; audit clean for production deps |
| 15 | Low | Stray junk files (`x.Id`, `Unauthorized(new`, empty lockfiles), duplicated `dealMoved` handler, `.env` not git-ignored | Fixed |

## Design notes / deviations
* Reset tokens use ASP.NET Core Identity's data-protection token (30 min, bound to the security stamp ⇒ single use, void after any password change). Nothing is stored, so there is no hash column; this meets the intent. **Requires persistent Data Protection keys** (`DataProtection__KeysPath`), otherwise links break on restart.
* `AddDefaultTokenProviders()` was missing: the existing admin "set new password" path (`GeneratePasswordResetTokenAsync`) most likely threw at runtime. Needs verification.
* Forgot-password does the e-mail send inline (small timing difference between known/unknown e-mail remains). Rate-limited to 5/min/IP.
* Access tokens now carry an `sst` claim, so **all existing sessions end at deploy**.

## Manual actions required from the owner
1. **Rotate the Neon password and JWT key now; delete/reset demo users on the live DB** (see SECRET-ROTATION.md). Optionally clean Git history.
2. **Schema:** no EF migrations exist (the DB was created with `EnsureCreated`, which never alters existing tables). Run on an existing DB:
   `ALTER TABLE "AuditLogs" ADD COLUMN "OrganizationId" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';` (legacy rows belong to the default org) — then create real migrations: `dotnet ef migrations add Initial -p src/Safqa.Infrastructure -s src/Safqa.API`. Until then production needs `Database__AllowEnsureCreated=true`.
3. Back4App env vars: `ConnectionStrings__Default`, `Jwt__Key`, `Cors__Origins__0` (your Vercel URL), `App__FrontendBaseUrl`, `Email__*`, `SEED_ADMIN_EMAIL/PASSWORD` if the DB is empty, `DataProtection__KeysPath` + volume.

## Acceptance criteria status (honest)
| # | Criterion | Status |
|---|---|---|
| 1–2 | No critical vuln / no active hard-coded secrets | Code fixed; **live credentials still need rotation by the owner**; history not rewritten |
| 3–5 | Reset secure+tested, JWT, CORS | Implemented; tests written but **unrun** |
| 6 | Demo seeding blocked in production | Implemented (startup refuses); unrun |
| 7–9 | Tenant isolation / tenant audit / authorization verified | Partly: fixes + unit tests (unrun); **no HTTP-level cross-tenant tests**, no per-endpoint authorization test suite |
| 10, 12 | Backend builds / tests pass | **Unverified** |
| 11, 13 | Frontend builds / tests pass | **Verified** |
| 14 | E2E workflow | **Not done** |
| 15–17 | Arabic/English, dark/light, responsive verified | Static fixes + unit tests for dir/lang/theme; **no visual verification at any breakpoint** |
| 18–19 | Docker builds, CI passes | **Unverified** (written) |
| 20 | Docs match implementation | Written from the code; screenshots missing |

## Remaining
* **Run `dotnet build && dotnet test` and fix anything the compiler finds** (most likely small typos/usings in untested C#).
* EF migrations (none exist) and database foreign keys / composite (org, id) keys / cascade rules.
* HTTP-level integration tests (`WebApplicationFactory` + PostgreSQL): cross-tenant read/update/PDF/export/audit/notifications, per-role authorization matrix, refresh-token rotation race.
* Tokens still in `localStorage` (XSS exposure) — move to HttpOnly cookie / BFF; `AllowedHosts=*`; forwarded-headers trust is open (documented).
* Public lead capture is bound to the default organisation; deal numbers use `COUNT+1`; unpaginated quote/product lists; manager *team-scope* rules and policy-based authorization not introduced; `ActivityLog` has no organisation column.
* UI for quote approval, products and routing rules is missing (workflow cannot be completed from the UI); admin team edit UI.
* Playwright E2E, screenshots, responsive/contrast audit with a real browser, Docker/CI verification, deployment verification.

## Final readiness assessment
**NOT READY** — supported by the verification table above: backend changes and CI are unverified, E2E and visual checks were not performed, and the exposed production credentials have not been rotated.

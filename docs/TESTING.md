# Testing

| Layer | Command | Covers |
|---|---|---|
| Backend unit | `dotnet test Safqa.sln` | lead conversion, round-robin, deal moves, quote maths, startup validation, password reset (real Identity token provider), tenant isolation of queries, dashboard overview maths (windows, change %, sources, rep scoping), tasks & activities rules, quote approve/reject rules, product updates, external-login codes |
| Backend PostgreSQL | same, with `TEST_POSTGRES_CONNECTION` | 30 concurrent leads → perfectly even round-robin; CHECK constraints |
| Backend HTTP integration | same, with `TEST_POSTGRES_CONNECTION` | boots the real app on an empty database through the EF migrations: anonymous access is refused, cookie flags, CSRF header, refresh rotation, logout, identical forgot-password answers, health/readiness, **cross-tenant read/update/approve/reject/export/PDF/task-link/audit** |
| Frontend unit/component | `cd frontend && npm test` | sign-in, social buttons, reset flow, callback, route guards by role, tasks, activities, products, approvals, dashboard KPIs, error/empty states, language + RTL, theme, API client (single-flight refresh, no token in storage), Sheet focus regression |
| Browser (Playwright) | `cd frontend && npx playwright install chromium && npm run e2e` | sign-in/reload/sign-out, wrong password, language + theme persistence, lead/task/product/approval/team/routing workflows, role restrictions, no horizontal overflow at 320/375/425/768/1024/1440/1920 px |

**Limits to know:** the browser tests mock the API (so they prove the UI, not the server); the HTTP integration tests need PostgreSQL and a Phase2 migration; no test exercises a real Google/GitHub round trip or real SMTP delivery.

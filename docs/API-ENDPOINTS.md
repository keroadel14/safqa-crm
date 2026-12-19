# API endpoint inventory (generated from the controllers; base path `/api/v1`)

Scope column: **Org** = every query filtered by the caller's `OrganizationId`; **Own** = reps additionally see only records they own (`ScopedTo`).
Validation = FluentValidation (`ValidationFilter`) unless stated. Errors use RFC 7807 `ProblemDetails` (`ExceptionMiddleware`).

| Method & route | Auth / role | Scope | Frontend consumer |
|---|---|---|---|
| POST `/auth/login` | anonymous, rate-limited | – | LoginPage |
| POST `/auth/refresh` | anonymous, rate-limited | – | axios interceptor |
| POST `/auth/logout` | anonymous (needs refresh token) | – | AuthProvider.logout |
| POST `/auth/forgot-password` | anonymous, 5/min/IP | – | LoginPage |
| POST `/auth/reset-password` | anonymous, 10/min/IP | – | ResetPasswordPage |
| GET `/auth/me` | any user | self | *(unused by the UI)* |
| GET `/leads` | any user | Org+Own | LeadsPage |
| POST `/leads` | any user (owner override: manager/admin, owner must be an active user of the org) | Org | LeadsPage |
| POST `/leads/public-capture` | anonymous; origin allow-list, honeypot, 10/min/IP | default org | external website form |
| POST `/leads/{id}/convert` | any user | Org+Own | LeadsPage |
| PUT `/leads/{id}/status` | any user | Org+Own | LeadsPage |
| GET `/leads/export` | Admin, Manager | Org | LeadsPage |
| GET `/deals/board` | any user | Org+Own | DealsBoard, LeadsPage, QuotesPage |
| POST `/deals/{id}/move-stage` | any user (optimistic `version`, 409 on conflict) | Org+Own | DealsBoard |
| GET `/deals/{id}/activities` | any user | Org+Own | DealsBoard |
| GET `/deals/export` | Admin, Manager | Org | DealsPage |
| GET `/quotes` | any user | Org+Own | QuotesPage |
| POST `/quotes` | any user (catalogue prices enforced; approval flag if discount > user limit) | Org+Own deal | QuotesPage |
| POST `/quotes/{id}/approve` | Admin, Manager (approver limit enforced) | Org | **none – no UI** |
| GET `/quotes/{id}/pdf` | any user | Org+Own | QuotesPage |
| GET `/products` | any user | Org | QuotesPage |
| POST `/products` | Admin, Manager | Org | **none – no UI** |
| GET `/dashboard`, GET `/search` | any user | Org+Own | DashboardPage, CommandPalette |
| GET/POST/PUT `/admin/users` | Admin (team must belong to org) | Org | AdminSettingsPage |
| GET/POST/PUT/DELETE `/admin/teams` | Admin | Org | AdminSettingsPage (no edit UI) |
| GET/POST/PUT `/admin/stages`, PUT `/admin/stages/reorder` | Admin | Org | AdminSettingsPage |
| GET/POST/PUT/DELETE `/admin/routing-rules` | Admin | Org | **none – no UI** |
| GET `/admin/audit-logs` | Admin | Org (`AuditLog.OrganizationId`) | AdminSettingsPage |
| WS `/hubs/notifications` | JWT (query `access_token`), org claim required | groups: `org:{id}`, user | NotificationsProvider |
| GET `/health/live`, `/health` | public, no details | – | platform probes |
| GET `/health/ready` | public, status only (DB + init) | – | platform probes |

Gaps found while building this table: no UI for quote approval, products, routing rules; `/auth/me` unused; list endpoints for quotes/products are not paginated; no automated HTTP-level contract tests yet.

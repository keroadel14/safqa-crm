# API endpoint inventory (`/api/v1`, from the controllers)

**Scope:** *Org* = every query is filtered by the caller's organisation; *Own* = reps additionally see only records they own (`ScopedTo`). Errors are RFC 7807 problem details. Policies: `AdminOnly` = Admin, `ManagerOrAdmin` = Manager + Admin. Request bodies are validated with FluentValidation. Cookie-based endpoints (`refresh`, `logout`) require the header `X-Requested-With: orvex`.

| Method & route | Auth | Scope / rules | UI consumer |
|---|---|---|---|
| POST `/auth/login` | anonymous, 20/min/IP | lockout after 5 failures; sets the HttpOnly refresh cookie; body has the access token and **no** refresh token | LoginPage |
| POST `/auth/refresh` | cookie + CSRF header, 20/min/IP | atomic rotation; reuse after 10 s revokes the whole family; clears the cookie on failure | api client |
| POST `/auth/logout` | cookie + CSRF header | revokes the token, clears the cookie | account menu |
| POST `/auth/forgot-password` | anonymous, 5/min/IP | identical answer for known/unknown e-mail | LoginPage |
| POST `/auth/reset-password` | anonymous, 10/min/IP | Identity token (30 min, single use); revokes all sessions | ResetPasswordPage |
| GET `/auth/me` | any user | self | *(unused)* |
| GET `/auth/external/providers` | anonymous | lists configured providers (google, github) | LoginPage |
| GET `/auth/external/{provider}/start` | anonymous, rate-limited | starts OAuth (PKCE, state) | LoginPage links |
| GET `/auth/external/{provider}/callback` | anonymous | existing active users only; links by provider id or VERIFIED e-mail; redirects with a 60 s one-time code | (redirect) |
| POST `/auth/external/exchange` | anonymous, rate-limited | single-use code → session cookie + access token | AuthCallbackPage |
| GET `/dashboard` | any | Org+Own: overdue tasks, meetings today, uncontacted/stalled counters, forecast | DashboardPage |
| GET `/dashboard/overview` | any | Org+Own: totals + 30-day change + 6-month trend for leads/deals/revenue/conversion, lead sources | DashboardPage |
| GET `/search` | any | Org+Own | CommandPalette |
| GET `/leads` | any | Org+Own, filter/search/paging | LeadsPage |
| POST `/leads` | any | owner override for manager/admin must be an active user of the org | LeadsPage |
| POST `/leads/public-capture` | anonymous, origin allow-list, honeypot, 10/min/IP | default organisation | external form |
| POST `/leads/{id}/convert` · PUT `/leads/{id}/status` | any | Org+Own | LeadsPage |
| GET `/leads/export` | ManagerOrAdmin | Org | LeadsPage |
| GET `/deals/board` · POST `/deals/{id}/move-stage` · GET `/deals/{id}/activities` | any | Org+Own; stage move uses optimistic `version` (409) | DealsBoard |
| GET `/deals/export` | ManagerOrAdmin | Org | DealsPage |
| GET `/quotes` | any | Org+Own, **paged**, `status` filter | QuotesPage, Approvals |
| POST `/quotes` | any | catalogue prices/VAT enforced; currency must match the deal; discount over the creator's limit → pending approval | QuotesPage |
| POST `/quotes/{id}/approve` | ManagerOrAdmin | pending only; not own quote unless admin; approver's discount limit applies | Approvals |
| POST `/quotes/{id}/reject` | ManagerOrAdmin | pending only; reason required; same rules | Approvals |
| GET `/quotes/{id}/pdf` | any | Org+Own | QuotesPage |
| GET `/products` | any | active catalogue (quote builder) | QuotesPage |
| GET `/products/manage` | ManagerOrAdmin | **paged**, search, `includeInactive` | ProductsPage |
| POST `/products` · PUT `/products/{id}` | ManagerOrAdmin | unique SKU per org; issued quotes keep their snapshot | ProductsPage |
| GET `/tasks` | any | Org+Own, **paged**, `state` filter | TasksPage, Dashboard |
| POST `/tasks` | any | linked lead/deal must be visible to the caller; syncs the deal's `NextTaskAt` | TasksPage |
| PUT `/tasks/{id}/state` | any | Org+Own | TasksPage |
| GET `/activities` | any | Org+Own, **paged**, `type` filter | ActivitiesPage, Dashboard |
| POST `/activities` | any | linked lead/deal must be visible; updates lead first-contact / deal last-activity | ActivitiesPage |
| GET/POST/PUT `/admin/users` | AdminOnly | team must belong to the org; role/active/password change revokes sessions | AdminSettings |
| GET/POST/PUT/DELETE `/admin/teams` | AdminOnly | manager must belong to the org | AdminSettings |
| GET/POST/PUT `/admin/stages`, PUT `/admin/stages/reorder` | AdminOnly | Org | AdminSettings |
| GET/POST/PUT/DELETE `/admin/routing-rules` | AdminOnly | team must belong to the org | AdminSettings |
| GET `/admin/audit-logs` | AdminOnly | **tenant-scoped**, paged | AdminSettings |
| WS `/hubs/notifications` | JWT (query `access_token`), org claim required | groups `org:{id}` and per-user; never broadcast | NotificationsProvider |
| GET `/health/live`, `/health` | public | status only | probes |
| GET `/health/ready` | public | database + initialisation, status only | probes |

Small bounded lists (users, teams, stages, routing rules) are intentionally not paged. Breaking changes versus the previous version: `GET /quotes` is now paged (`{items,total,page,pageSize}`); `POST /auth/refresh` and `/auth/logout` read the cookie instead of a JSON body; `/auth/*` responses no longer contain the refresh token; `POST /auth/reset-password` needs `{email, token, newPassword}`.

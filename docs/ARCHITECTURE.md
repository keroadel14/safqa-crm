# Architecture

## Layers (Clean Architecture)
```mermaid
flowchart LR
  Web[React SPA] -->|REST + SignalR| API
  subgraph Backend
    API[Safqa.API<br/>controllers, auth, hubs, config] --> App[Safqa.Application<br/>MediatR handlers, rules, abstractions]
    API --> Infra[Safqa.Infrastructure<br/>EF Core DbContext, seeding, middleware]
    Infra --> App
    App --> Domain[Safqa.Domain<br/>entities, enums]
    Infra --> Domain
  end
  Infra --> PG[(PostgreSQL)]
```
`Application` depends only on `Domain` and abstractions (`IAppDbContext`, `ICurrentUser`, `IEmailService`). `Safqa.API` wires everything and contains the simple CRUD controllers; complex workflows (lead conversion, deal moves) are MediatR handlers with FluentValidation behaviours.

## Multi-tenancy
Every business row carries `OrganizationId`. There is **no global tenant query filter**: isolation is enforced explicitly — controllers filter by `me.OrganizationId`, `ScopedTo(me)` adds "reps only see their own" on top, and handlers receive `ICurrentUser`. Foreign keys are *not* declared in the schema, so cross-tenant references are prevented in code (every lookup of a referenced id is org-filtered) rather than by the database. `AuditLog` is stamped with the owning organisation from the audited entity and the actor from the JWT `sub` claim; sensitive property names are never written. SignalR connections join `org:{OrganizationId}` and a per-user group; nothing is broadcast with `Clients.All`.

## Authentication
```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  B->>A: POST /auth/login
  A-->>B: access JWT (15 min, HS256, claims sub/role/org/sst) + refresh token (stored hashed)
  B->>A: requests with Bearer token
  A->>A: validate signature/issuer/audience/lifetime, then DB check: user active, security stamp, role, org
  B->>A: POST /auth/refresh (on 401, single-flight)
  A->>A: atomic UPDATE ... WHERE RevokedAt IS NULL (claims the old token)
  A-->>B: new pair; reuse of a revoked token revokes all of the user's tokens
```
## Password reset
```mermaid
sequenceDiagram
  participant U as User
  participant A as API
  participant M as Mail
  U->>A: POST /auth/forgot-password {email}
  A-->>U: 200 generic message (always)
  A->>M: link with Identity data-protection token (30 min, bound to security stamp)
  U->>A: POST /auth/reset-password {email, token, newPassword}
  A->>A: validate token → password policy → set password (stamp changes ⇒ token & access tokens die) → revoke refresh tokens
```
## Lead routing (round robin)
`LeadRoutingService.PickOwnerAsync` selects the rule (exact source, else catch-all), lists active reps (team-scoped if the rule has a team) ordered by id and takes the one after `LastAssignedUserId`. The cursor is saved in the same `SaveChanges` as the new lead. `LeadRoutingRule` has PostgreSQL `xmin` as concurrency token: if a concurrent request advanced the cursor first, the save fails, tracked state is discarded and the pick is repeated (max 5 attempts, then 409). No global lock.

## Deal lifecycle & quotes
Deal stage moves carry the client's `version`; a stale version → HTTP 409. Won/Lost stages set probability and closing data; every move writes stage history and an activity log. Quote totals are computed on the server (`QuoteCalculator`: per-line rounding, discount then VAT). Product lines take price/VAT from the catalogue of the caller's organisation; a discount above the creator's limit puts the quote in `PendingApproval`; approval requires Admin/Manager whose own limit covers the discount (admins unlimited).

## Notifications
Controllers/handlers call `IHubContext<NotificationsHub>`: `leadAssigned` → the owner's user group; `dealMoved` → the organisation group. The hub rejects connections without an org claim.

## Deployment
```mermaid
flowchart LR
  Browser --> Vercel[Vercel static SPA + rewrites] --> Back4App[API container :8080] --> Neon[(PostgreSQL)]
  Browser -.->|local| Nginx[nginx-unprivileged :8080] --> API2[API container] --> PG2[(Postgres container)]
```
Startup: configuration is validated (fail fast) → API starts listening → `DatabaseInitializer` migrates/creates schema and seeds in the background; `/health/ready` stays 503 until it succeeds, and a failure stops the process with exit code 1.

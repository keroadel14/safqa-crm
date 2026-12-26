# Interview guide — what to say, grounded in this codebase

**Why Clean Architecture?** Business rules (lead conversion, stage moves, routing) live in `Safqa.Application` and are unit-tested against an in-memory `IAppDbContext` without HTTP. Trade-off: simple CRUD controllers talk to the DbContext directly instead of going through repositories — less ceremony, but those controllers are only testable with a database.

**How does multi-tenancy work?** Shared database, `OrganizationId` column on every business row, explicit filtering (no global filter), `ScopedTo` for rep-level ownership. Trade-off: easy to read, but one forgotten `Where` leaks data — hence cross-tenant tests and the `AuditLog` fix I made (it used to return all tenants' logs). Honest gap: no DB foreign keys, so referenced ids are validated in code; public lead capture is bound to the default org.

**How is authorization enforced?** `[Authorize(Roles=…)]` on endpoints + data scoping in queries + server-side checks of every referenced id (owner, team, product, stage). Sessions: access token in memory, rotating refresh token in an HttpOnly SameSite=Strict cookie with a CSRF header and an atomic rotation (the cookie replaced localStorage, which any XSS could read). Access tokens are re-validated against the database each request (active flag, security stamp, role, org), so deactivation and password reset take effect immediately.

**Round robin & concurrency?** Cursor on the routing rule + PostgreSQL `xmin` optimistic concurrency + bounded retry in `CreateRoutedLeadAsync`. Why not a lock? It only serialises when two requests collide, and needs no global lock. The PostgreSQL integration test fires 30 concurrent creations and expects an exact 10/10/10 split (runs in CI; EF InMemory cannot prove it).

**Deal concurrency?** `version` column + 409 on stale moves; UI rolls back the optimistic update and reloads.

**Quote calculations?** Server-only, `decimal`, per-line rounding, `QuoteCalculator` boundary tests; product prices come from the catalogue, so a client cannot change a price by editing the request.

**SignalR?** JWT via query string for WebSockets, per-user and per-organisation groups, never `Clients.All`.

**Transactions?** One `SaveChanges` per unit of work (lead conversion creates company, contact, deal, history atomically).

**Security work you did?** Found live DB credentials in a public repo (rotated/removed), an unauthenticated password-reset-by-email, wildcard CORS, always-on demo seeding with a known admin password, tenant leak in audit logs, cross-tenant merge in lead conversion. Explain the fix for each and that history still contains the leaked values until rewritten.

**How is it tested?** xUnit (rules, calculations, password-reset flow with real Identity token provider, startup validation, tenant isolation), PostgreSQL integration tests (concurrency, CHECK constraints), Vitest + Testing Library on the frontend (reset flow, protected routes, single-flight token refresh, language/RTL/theme switching, error states), CI on every push.

**Trade-offs / what you'd do next:** HttpOnly-cookie or BFF sessions instead of `localStorage`; real EF migrations; foreign keys + composite (org, id) keys; HTTP-level integration tests with `WebApplicationFactory`; quote-approval UI; per-tenant public capture keys.

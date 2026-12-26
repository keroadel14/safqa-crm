# Database & migrations

PostgreSQL 16 through EF Core 8 (Npgsql). Production never uses `EnsureCreated`: startup applies the EF migrations (`DatabaseInitializer`) and **fails** (process exits with code 1, `/health/ready` stays 503) if that is impossible. `Database__AllowEnsureCreated=true` exists only for throw-away databases and is ignored when migrations exist.

## Migrations in this repository
| Migration | Status |
|---|---|
| `20261219132907_InitialCreate` | committed, applied and tested on PostgreSQL 16 (previous round) |
| `Phase2` (foreign keys, indexes, quote rejection columns) | **must be generated once** — see below |

**Why Phase2 is not included:** `dotnet ef` needs the NuGet packages, which the environment that produced this version cannot download. The model changes are in `SafqaDbContext` / `Entities2.cs`. Generate the migration (one command, ~10 s):
```bash
dotnet tool install --global dotnet-ef --version 8.0.8
dotnet ef migrations add Phase2 -p src/Safqa.Infrastructure -s src/Safqa.Infrastructure -o Persistence/Migrations
git add -A && git commit -m "EF migration: Phase2"
```
CI re-checks this on every push (job `backend`, step *Migrations are in sync with the model*), and the HTTP integration tests apply the migrations to an empty database, so a missing migration fails loudly instead of silently.

## What Phase2 changes
* `Quotes`: `RejectedBy`, `RejectedAt`, `RejectionReason`.
* Indexes: leads (org,status,created) and (org,source); deals (org,status,closed); quotes (org,status,created); tasks (org,state,due); activities (org,occurred).
* Foreign keys (no cascading hard-deletes; the app soft-deletes): deals → stage (restrict), company/contact (set null); contacts → company (set null); quotes → deal (restrict); quote lines → product (set null); tasks/activities → deal/lead (set null); stage history → deal/stage (restrict).
* Already in `InitialCreate`: CHECK constraints for money and percentages (`ck_quote_totals`, `ck_quoteline_values`, `ck_product_price`), unique `(OrganizationId, Number)` for deals/quotes and `(OrganizationId, Sku)` for products, the round-robin `xmin` concurrency token.

Cross-tenant references (e.g. a deal pointing at another organisation's company) are prevented in code — every referenced id is looked up inside the caller's organisation — not by composite foreign keys. That is a documented limitation.

## Paths
**Fresh database:** start the API (it migrates and seeds as configured) or `dotnet ef database update`.

**Database created by the previous version with `EnsureCreated` (no `__EFMigrationsHistory`):**
1. Back up.
2. Run `docs/sql/001_upgrade_existing_database.sql` (adds `AuditLogs.OrganizationId`, CHECK constraints) and `docs/sql/002_phase2_schema_upgrade.sql` (Phase2, idempotent; its header lists pre-checks for orphaned rows).
3. Baseline EF so it does not try to re-create tables:
   ```sql
   CREATE TABLE IF NOT EXISTS "__EFMigrationsHistory" ("MigrationId" varchar(150) PRIMARY KEY, "ProductVersion" varchar(32) NOT NULL);
   INSERT INTO "__EFMigrationsHistory" VALUES ('20261219132907_InitialCreate', '8.0.8'), ('<Phase2 migration id>', '8.0.8') ON CONFLICT DO NOTHING;
   ```
   (use the exact file name prefix of the generated Phase2 migration.)

Nothing here drops or rewrites data. Never point `dotnet ef database update` at production without a backup.

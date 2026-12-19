-- One-off upgrade for a database created by the OLD version (EnsureCreated never alters existing tables).
-- Safe to run more than once. Review, then run with psql against YOUR database (after rotating credentials).
BEGIN;

-- Audit logs become tenant-scoped. Legacy rows all belong to the default organisation.
ALTER TABLE "AuditLogs" ADD COLUMN IF NOT EXISTS "OrganizationId" uuid NOT NULL DEFAULT '00000000-0000-0000-0000-000000000001';
CREATE INDEX IF NOT EXISTS "IX_AuditLogs_OrganizationId_At" ON "AuditLogs" ("OrganizationId", "At");
CREATE INDEX IF NOT EXISTS "IX_AuditLogs_OrganizationId_EntityType_EntityId" ON "AuditLogs" ("OrganizationId", "EntityType", "EntityId");

-- Data-integrity CHECK constraints (fails if existing rows violate them: fix the data first).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_quote_totals') THEN
    ALTER TABLE "Quotes" ADD CONSTRAINT ck_quote_totals CHECK ("Subtotal" >= 0 AND "DiscountTotal" >= 0 AND "VatTotal" >= 0 AND "Total" >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_quoteline_values') THEN
    ALTER TABLE "QuoteLines" ADD CONSTRAINT ck_quoteline_values CHECK ("Quantity" > 0 AND "UnitPrice" >= 0 AND "DiscountPct" BETWEEN 0 AND 100 AND "VatRate" BETWEEN 0 AND 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_product_price') THEN
    ALTER TABLE "Products" ADD CONSTRAINT ck_product_price CHECK ("UnitPrice" >= 0 AND "VatRate" BETWEEN 0 AND 100);
  END IF;
END $$;

-- LeadRoutingRule concurrency token uses PostgreSQL's built-in system column xmin: nothing to create.
COMMIT;

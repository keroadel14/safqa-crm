-- ORVEX CRM - schema upgrade for databases created BEFORE the foreign keys / task+activity indexes / quote rejection fields existed.
-- Preferred path: `dotnet ef migrations add Phase2 -p src/Safqa.Infrastructure -s src/Safqa.Infrastructure -o Persistence/Migrations`
-- then `dotnet ef database update` (see docs/DATABASE.md). Use THIS script only for a database that you cannot migrate with EF.
-- Idempotent, never drops or rewrites data. Review the pre-checks first: foreign keys fail if orphaned rows already exist.
BEGIN;

-- 0) pre-checks (each must return 0 rows; fix data first if not)
--   SELECT "Id" FROM "Deals" d WHERE NOT EXISTS (SELECT 1 FROM "Stages" s WHERE s."Id" = d."StageId");
--   SELECT "Id" FROM "Quotes" q WHERE NOT EXISTS (SELECT 1 FROM "Deals" d WHERE d."Id" = q."DealId");

-- 1) quote rejection fields
ALTER TABLE "Quotes" ADD COLUMN IF NOT EXISTS "RejectedBy" uuid NULL;
ALTER TABLE "Quotes" ADD COLUMN IF NOT EXISTS "RejectedAt" timestamp with time zone NULL;
ALTER TABLE "Quotes" ADD COLUMN IF NOT EXISTS "RejectionReason" text NULL;

-- 2) indexes
CREATE INDEX IF NOT EXISTS "IX_Leads_OrganizationId_Status_CreatedAt" ON "Leads" ("OrganizationId","Status","CreatedAt");
CREATE INDEX IF NOT EXISTS "IX_Leads_OrganizationId_Source" ON "Leads" ("OrganizationId","Source");
CREATE INDEX IF NOT EXISTS "IX_Deals_OrganizationId_Status_ClosedAt" ON "Deals" ("OrganizationId","Status","ClosedAt");
CREATE INDEX IF NOT EXISTS "IX_Quotes_OrganizationId_Status_CreatedAt" ON "Quotes" ("OrganizationId","Status","CreatedAt");
CREATE INDEX IF NOT EXISTS "IX_Tasks_OrganizationId_State_DueAt" ON "Tasks" ("OrganizationId","State","DueAt");
CREATE INDEX IF NOT EXISTS "IX_Activities_OrganizationId_OccurredAt" ON "Activities" ("OrganizationId","OccurredAt");

-- 3) foreign keys (restrict / set null, never cascade hard-deletes)
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Deals_Stages_StageId') THEN
    ALTER TABLE "Deals" ADD CONSTRAINT "FK_Deals_Stages_StageId" FOREIGN KEY ("StageId") REFERENCES "Stages" ("Id") ON DELETE RESTRICT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Deals_Companies_CompanyId') THEN
    ALTER TABLE "Deals" ADD CONSTRAINT "FK_Deals_Companies_CompanyId" FOREIGN KEY ("CompanyId") REFERENCES "Companies" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Deals_Contacts_PrimaryContactId') THEN
    ALTER TABLE "Deals" ADD CONSTRAINT "FK_Deals_Contacts_PrimaryContactId" FOREIGN KEY ("PrimaryContactId") REFERENCES "Contacts" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Contacts_Companies_CompanyId') THEN
    ALTER TABLE "Contacts" ADD CONSTRAINT "FK_Contacts_Companies_CompanyId" FOREIGN KEY ("CompanyId") REFERENCES "Companies" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Quotes_Deals_DealId') THEN
    ALTER TABLE "Quotes" ADD CONSTRAINT "FK_Quotes_Deals_DealId" FOREIGN KEY ("DealId") REFERENCES "Deals" ("Id") ON DELETE RESTRICT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_QuoteLines_Products_ProductId') THEN
    ALTER TABLE "QuoteLines" ADD CONSTRAINT "FK_QuoteLines_Products_ProductId" FOREIGN KEY ("ProductId") REFERENCES "Products" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Tasks_Deals_DealId') THEN
    ALTER TABLE "Tasks" ADD CONSTRAINT "FK_Tasks_Deals_DealId" FOREIGN KEY ("DealId") REFERENCES "Deals" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Tasks_Leads_LeadId') THEN
    ALTER TABLE "Tasks" ADD CONSTRAINT "FK_Tasks_Leads_LeadId" FOREIGN KEY ("LeadId") REFERENCES "Leads" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Activities_Deals_DealId') THEN
    ALTER TABLE "Activities" ADD CONSTRAINT "FK_Activities_Deals_DealId" FOREIGN KEY ("DealId") REFERENCES "Deals" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_Activities_Leads_LeadId') THEN
    ALTER TABLE "Activities" ADD CONSTRAINT "FK_Activities_Leads_LeadId" FOREIGN KEY ("LeadId") REFERENCES "Leads" ("Id") ON DELETE SET NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_StageHistory_Deals_DealId') THEN
    ALTER TABLE "StageHistory" ADD CONSTRAINT "FK_StageHistory_Deals_DealId" FOREIGN KEY ("DealId") REFERENCES "Deals" ("Id") ON DELETE RESTRICT; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'FK_StageHistory_Stages_ToStageId') THEN
    ALTER TABLE "StageHistory" ADD CONSTRAINT "FK_StageHistory_Stages_ToStageId" FOREIGN KEY ("ToStageId") REFERENCES "Stages" ("Id") ON DELETE RESTRICT; END IF;
END $$;

COMMIT;

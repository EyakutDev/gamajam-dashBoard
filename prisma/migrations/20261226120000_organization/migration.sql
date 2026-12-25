-- CreateEnum
CREATE TYPE "BudgetSource" AS ENUM ('SPONSOR', 'PAYOUT', 'MEAL');

-- CreateEnum
CREATE TYPE "EquipmentKind" AS ENUM ('COMPUTER', 'PERIPHERAL', 'AV', 'NETWORK', 'OTHER');

-- DropIndex
DROP INDEX "BudgetItem_eventId_type_idx";

-- AlterTable
ALTER TABLE "BudgetItem" ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "documentNo" TEXT;

-- AlterTable
ALTER TABLE "Equipment" ADD COLUMN     "kind" "EquipmentKind" NOT NULL DEFAULT 'COMPUTER';

-- AlterTable
ALTER TABLE "EquipmentAllocation" ADD COLUMN     "workspaceId" TEXT,
ALTER COLUMN "teamId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "MealPlan" ADD COLUMN     "isConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "location" TEXT;

-- AlterTable
ALTER TABLE "OrganizerTask" ADD COLUMN     "completedAt" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "Sponsor" ADD COLUMN     "inKindValue" DECIMAL(12,2);

-- CreateTable
CREATE TABLE "BudgetCategory" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "type" "BudgetType" NOT NULL,
    "name" TEXT NOT NULL,
    "planned" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "source" "BudgetSource",
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BudgetCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCategory_eventId_type_name_key" ON "BudgetCategory"("eventId", "type", "name");

-- CreateIndex
CREATE UNIQUE INDEX "BudgetCategory_eventId_source_key" ON "BudgetCategory"("eventId", "source");

-- CreateIndex
CREATE INDEX "BudgetItem_eventId_date_idx" ON "BudgetItem"("eventId", "date");

-- CreateIndex
CREATE INDEX "BudgetItem_categoryId_idx" ON "BudgetItem"("categoryId");

-- CreateIndex
CREATE INDEX "BudgetItem_sponsorId_idx" ON "BudgetItem"("sponsorId");

-- CreateIndex
CREATE UNIQUE INDEX "Equipment_eventId_serialNo_key" ON "Equipment"("eventId", "serialNo");

-- CreateIndex
CREATE INDEX "EquipmentAllocation_equipmentId_returnedAt_idx" ON "EquipmentAllocation"("equipmentId", "returnedAt");

-- CreateIndex
CREATE INDEX "EquipmentAllocation_teamId_idx" ON "EquipmentAllocation"("teamId");

-- CreateIndex
CREATE INDEX "EquipmentAllocation_workspaceId_idx" ON "EquipmentAllocation"("workspaceId");

-- CreateIndex
CREATE INDEX "MealPlan_eventId_date_idx" ON "MealPlan"("eventId", "date");

-- CreateIndex
CREATE INDEX "OrganizerTask_eventId_status_idx" ON "OrganizerTask"("eventId", "status");

-- CreateIndex
CREATE INDEX "Sponsor_eventId_idx" ON "Sponsor"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "Workspace_eventId_name_key" ON "Workspace"("eventId", "name");

-- AddForeignKey
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "BudgetCategory_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BudgetItem" ADD CONSTRAINT "BudgetItem_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "BudgetCategory"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Mevcut etkinliklere varsayılan bütçe kategorileri (yeni etkinlikler: modules/organization/defaults.ts)
INSERT INTO "BudgetCategory" ("id", "eventId", "type", "name", "source", "order")
SELECT gen_random_uuid()::text, e."id", v.type::"BudgetType", v.name, v.source::"BudgetSource", v.ord
FROM "Event" e CROSS JOIN (VALUES
  ('INCOME', 'Sponsorluk', 'SPONSOR', 1),
  ('INCOME', 'Üniversite desteği', NULL, 2),
  ('INCOME', 'Diğer gelir', NULL, 3),
  ('EXPENSE', 'Eğitmen ve asistan ücretleri', 'PAYOUT', 1),
  ('EXPENSE', 'Yemek ve ikram', 'MEAL', 2),
  ('EXPENSE', 'Ekipman', NULL, 3),
  ('EXPENSE', 'Ödüller', NULL, 4),
  ('EXPENSE', 'Baskı ve tanıtım', NULL, 5),
  ('EXPENSE', 'Ulaşım', NULL, 6),
  ('EXPENSE', 'Diğer gider', NULL, 7)
) AS v(type, name, source, ord);

-- Eski serbest metin kategoriler tabloya taşınır, sonra sütun kaldırılır
INSERT INTO "BudgetCategory" ("id", "eventId", "type", "name", "order")
SELECT gen_random_uuid()::text, i."eventId", i."type", i."category", 50 FROM "BudgetItem" i GROUP BY i."eventId", i."type", i."category"
ON CONFLICT ("eventId", "type", "name") DO NOTHING;
UPDATE "BudgetItem" i SET "categoryId" = c."id" FROM "BudgetCategory" c WHERE c."eventId" = i."eventId" AND c."type" = i."type" AND c."name" = i."category";
ALTER TABLE "BudgetItem" ALTER COLUMN "categoryId" SET NOT NULL, DROP COLUMN "category";

-- Uygulama hatasıyla bile bozulmaması gereken kurallar
ALTER TABLE "BudgetItem" ADD CONSTRAINT "BudgetItem_amount_positive" CHECK ("amount" > 0);
ALTER TABLE "BudgetCategory" ADD CONSTRAINT "BudgetCategory_planned_nonneg" CHECK ("planned" >= 0);
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_quantity_positive" CHECK ("quantity" >= 1);
ALTER TABLE "Workspace" ADD CONSTRAINT "Workspace_capacity_positive" CHECK ("capacity" >= 1);
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_quantity_positive" CHECK ("quantity" >= 1);
ALTER TABLE "EquipmentAllocation" ADD CONSTRAINT "EquipmentAllocation_one_target" CHECK (num_nonnulls("teamId", "workspaceId") = 1);

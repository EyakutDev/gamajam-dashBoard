-- AlterTable
ALTER TABLE "AwardCategory" ADD COLUMN     "criterionId" TEXT;

-- CreateIndex
CREATE INDEX "AwardCategory_eventId_idx" ON "AwardCategory"("eventId");

-- AddForeignKey
ALTER TABLE "AwardCategory" ADD CONSTRAINT "AwardCategory_criterionId_fkey" FOREIGN KEY ("criterionId") REFERENCES "Criterion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

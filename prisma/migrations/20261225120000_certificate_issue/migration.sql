-- DropIndex
DROP INDEX "Certificate_eventId_userId_kind_awardKey_key";

-- AlterTable
ALTER TABLE "Certificate" ADD COLUMN     "accent" TEXT NOT NULL DEFAULT '#D2452E',
ADD COLUMN     "activeKey" TEXT,
ADD COLUMN     "holderName" TEXT NOT NULL,
ADD COLUMN     "revokedById" TEXT,
ADD COLUMN     "signatory" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_activeKey_key" ON "Certificate"("activeKey");

-- CreateIndex
CREATE INDEX "Certificate_eventId_kind_idx" ON "Certificate"("eventId", "kind");

-- CreateIndex
CREATE INDEX "Certificate_userId_idx" ON "Certificate"("userId");


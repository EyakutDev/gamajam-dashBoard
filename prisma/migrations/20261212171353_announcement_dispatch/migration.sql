-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN     "dispatchInfo" JSONB,
ADD COLUMN     "pinned" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "postToTeams" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- CreateIndex
CREATE INDEX "Announcement_dispatchedAt_publishAt_idx" ON "Announcement"("dispatchedAt", "publishAt");

-- DropIndex
DROP INDEX "MediaItem_eventId_createdAt_idx";

-- DropIndex
DROP INDEX "MediaReport_mediaId_reporterId_key";

-- AlterTable
ALTER TABLE "FileObject" ADD COLUMN     "height" INTEGER,
ADD COLUMN     "width" INTEGER;

-- AlterTable
ALTER TABLE "MediaReport" ADD COLUMN     "commentId" TEXT,
ADD COLUMN     "targetKey" TEXT NOT NULL;

-- CreateIndex
CREATE INDEX "MediaComment_mediaId_createdAt_idx" ON "MediaComment"("mediaId", "createdAt");

-- CreateIndex
CREATE INDEX "MediaItem_eventId_status_createdAt_idx" ON "MediaItem"("eventId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "MediaItem_albumId_idx" ON "MediaItem"("albumId");

-- CreateIndex
CREATE INDEX "MediaReport_status_createdAt_idx" ON "MediaReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MediaReport_targetKey_reporterId_key" ON "MediaReport"("targetKey", "reporterId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaTag_mediaId_userId_key" ON "MediaTag"("mediaId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "MediaTag_mediaId_teamId_key" ON "MediaTag"("mediaId", "teamId");

-- AddForeignKey
ALTER TABLE "MediaReport" ADD CONSTRAINT "MediaReport_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "MediaComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "studentVerifiedAt" TIMESTAMPTZ,
ADD COLUMN     "studentVerifiedBy" TEXT;

-- AlterTable
ALTER TABLE "FileObject" ADD COLUMN     "uploadNonce" TEXT;

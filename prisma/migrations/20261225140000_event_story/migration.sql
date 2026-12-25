-- AlterTable
ALTER TABLE "EventTheme" ADD COLUMN     "story" JSONB NOT NULL DEFAULT '{}',
ALTER COLUMN "primaryColor" SET DEFAULT '#C4452B',
ALTER COLUMN "accentColor" SET DEFAULT '#F2B134',
ALTER COLUMN "backgroundColor" SET DEFAULT '#F4EFDC',
ALTER COLUMN "textColor" SET DEFAULT '#1B2C25',
ALTER COLUMN "headingFont" SET DEFAULT 'Jersey 10',
ALTER COLUMN "bodyFont" SET DEFAULT 'Atkinson Hyperlegible';


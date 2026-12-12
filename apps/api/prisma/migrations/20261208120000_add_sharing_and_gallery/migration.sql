-- CreateEnum
CREATE TYPE "GalleryLicence" AS ENUM ('cc_by_4', 'cc_by_nc_4', 'cc0', 'all_rights_reserved');

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('copyright', 'inappropriate', 'spam', 'other');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('open', 'dismissed', 'actioned');

-- AlterTable
ALTER TABLE "patterns" ADD COLUMN     "copiedFromPatternId" TEXT,
ADD COLUMN     "copyCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shareToken" TEXT,
ADD COLUMN     "sharedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "gallery_listings" (
    "id" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "craftType" "PatternType" NOT NULL,
    "licence" "GalleryLicence" NOT NULL,
    "creditName" TEXT,
    "rightsConfirmedAt" TIMESTAMP(3) NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gallery_listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pattern_reports" (
    "id" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "details" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "pattern_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "patterns_shareToken_key" ON "patterns"("shareToken");

-- CreateIndex
CREATE UNIQUE INDEX "gallery_listings_patternId_key" ON "gallery_listings"("patternId");

-- CreateIndex
CREATE INDEX "gallery_listings_craftType_publishedAt_idx" ON "gallery_listings"("craftType", "publishedAt");

-- CreateIndex
CREATE INDEX "gallery_listings_publishedAt_idx" ON "gallery_listings"("publishedAt");

-- CreateIndex
CREATE INDEX "pattern_reports_patternId_status_idx" ON "pattern_reports"("patternId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "pattern_reports_patternId_reporterId_key" ON "pattern_reports"("patternId", "reporterId");

-- AddForeignKey
ALTER TABLE "patterns" ADD CONSTRAINT "patterns_copiedFromPatternId_fkey" FOREIGN KEY ("copiedFromPatternId") REFERENCES "patterns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gallery_listings" ADD CONSTRAINT "gallery_listings_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "patterns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pattern_reports" ADD CONSTRAINT "pattern_reports_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "patterns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pattern_reports" ADD CONSTRAINT "pattern_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('user', 'moderator', 'admin');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'user';

-- AlterTable
ALTER TABLE "patterns" ADD COLUMN     "galleryRemovedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "pattern_reports" ADD COLUMN     "linkRevoked" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "resolutionNote" TEXT,
ADD COLUMN     "resolvedById" TEXT;

-- CreateIndex
CREATE INDEX "pattern_reports_status_createdAt_idx" ON "pattern_reports"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "pattern_reports" ADD CONSTRAINT "pattern_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

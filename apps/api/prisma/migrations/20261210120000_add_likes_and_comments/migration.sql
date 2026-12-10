-- AlterTable
ALTER TABLE "patterns" ADD COLUMN     "commentsEnabled" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "likeCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "pattern_likes" (
    "patternId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pattern_likes_pkey" PRIMARY KEY ("patternId","userId")
);

-- CreateTable
CREATE TABLE "pattern_comments" (
    "id" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "authorId" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMP(3),
    "hiddenAt" TIMESTAMP(3),
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "pattern_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "comment_reports" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "reason" "ReportReason" NOT NULL,
    "details" TEXT,
    "status" "ReportStatus" NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,
    "resolutionNote" TEXT,

    CONSTRAINT "comment_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pattern_likes_patternId_createdAt_idx" ON "pattern_likes"("patternId", "createdAt");

-- CreateIndex
CREATE INDEX "pattern_likes_userId_idx" ON "pattern_likes"("userId");

-- CreateIndex
CREATE INDEX "pattern_comments_patternId_createdAt_id_idx" ON "pattern_comments"("patternId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "pattern_comments_authorId_idx" ON "pattern_comments"("authorId");

-- CreateIndex
CREATE INDEX "comment_reports_commentId_status_idx" ON "comment_reports"("commentId", "status");

-- CreateIndex
CREATE INDEX "comment_reports_status_createdAt_idx" ON "comment_reports"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "comment_reports_commentId_reporterId_key" ON "comment_reports"("commentId", "reporterId");

-- AddForeignKey
ALTER TABLE "pattern_likes" ADD CONSTRAINT "pattern_likes_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "patterns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pattern_likes" ADD CONSTRAINT "pattern_likes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pattern_comments" ADD CONSTRAINT "pattern_comments_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "patterns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pattern_comments" ADD CONSTRAINT "pattern_comments_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reports" ADD CONSTRAINT "comment_reports_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "pattern_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reports" ADD CONSTRAINT "comment_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment_reports" ADD CONSTRAINT "comment_reports_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Not expressible in schema.prisma: the API trims and checks comments, and the
-- database refuses anything it would have refused (1-1000 code points, not
-- blank) in case another writer forgets.
ALTER TABLE "pattern_comments" ADD CONSTRAINT "pattern_comments_body_length_check"
    CHECK (char_length("body") BETWEEN 1 AND 1000 AND "body" ~ '[^[:space:]]');

ALTER TABLE "patterns" ADD CONSTRAINT "patterns_likeCount_check" CHECK ("likeCount" >= 0);

-- patterns.likeCount mirrors the number of pattern_likes rows so the gallery
-- can sort and keyset-page by it. A trigger keeps it right for every way a
-- like comes or goes, including the cascade when a user account is deleted.
CREATE FUNCTION "pattern_likes_maintain_count"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE "patterns" SET "likeCount" = "likeCount" + 1 WHERE "id" = NEW."patternId";
        RETURN NEW;
    END IF;
    -- When the pattern itself is being deleted this matches no row.
    UPDATE "patterns" SET "likeCount" = GREATEST("likeCount" - 1, 0) WHERE "id" = OLD."patternId";
    RETURN OLD;
END;
$$;

CREATE TRIGGER "pattern_likes_maintain_count"
    AFTER INSERT OR DELETE ON "pattern_likes"
    FOR EACH ROW EXECUTE FUNCTION "pattern_likes_maintain_count"();

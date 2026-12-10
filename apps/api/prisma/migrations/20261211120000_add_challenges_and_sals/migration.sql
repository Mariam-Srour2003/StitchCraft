-- CreateTable
CREATE TABLE "challenges" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "theme" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "allowedCrafts" "PatternType"[] DEFAULT ARRAY[]::"PatternType"[],
    "maxEntriesPerUser" INTEGER NOT NULL DEFAULT 1,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_entries" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "challenge_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stitch_alongs" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "patternId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "creditName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stitch_alongs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sal_parts" (
    "id" TEXT NOT NULL,
    "salId" TEXT NOT NULL,
    "index" INTEGER NOT NULL,
    "rowStart" INTEGER NOT NULL,
    "rowEnd" INTEGER NOT NULL,
    "unlocksAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sal_parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sal_participants" (
    "salId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "showName" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sal_participants_pkey" PRIMARY KEY ("salId","userId")
);

-- CreateTable
CREATE TABLE "sal_part_progress" (
    "partId" TEXT NOT NULL,
    "salId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "doneAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sal_part_progress_pkey" PRIMARY KEY ("partId","userId")
);

-- CreateTable
CREATE TABLE "sal_updates" (
    "id" TEXT NOT NULL,
    "salId" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sal_updates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "challenges_startsAt_idx" ON "challenges"("startsAt");

-- CreateIndex
CREATE INDEX "challenges_endsAt_idx" ON "challenges"("endsAt");

-- CreateIndex
CREATE INDEX "challenge_entries_challengeId_submittedAt_idx" ON "challenge_entries"("challengeId", "submittedAt");

-- CreateIndex
CREATE INDEX "challenge_entries_challengeId_userId_idx" ON "challenge_entries"("challengeId", "userId");

-- CreateIndex
CREATE INDEX "challenge_entries_userId_idx" ON "challenge_entries"("userId");

-- CreateIndex
CREATE INDEX "challenge_entries_patternId_idx" ON "challenge_entries"("patternId");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_entries_challengeId_patternId_key" ON "challenge_entries"("challengeId", "patternId");

-- CreateIndex
CREATE INDEX "stitch_alongs_hostId_idx" ON "stitch_alongs"("hostId");

-- CreateIndex
CREATE INDEX "stitch_alongs_patternId_idx" ON "stitch_alongs"("patternId");

-- CreateIndex
CREATE INDEX "stitch_alongs_createdAt_idx" ON "stitch_alongs"("createdAt");

-- CreateIndex
CREATE INDEX "sal_parts_salId_unlocksAt_idx" ON "sal_parts"("salId", "unlocksAt");

-- CreateIndex
CREATE UNIQUE INDEX "sal_parts_salId_index_key" ON "sal_parts"("salId", "index");

-- CreateIndex
CREATE UNIQUE INDEX "sal_parts_id_salId_key" ON "sal_parts"("id", "salId");

-- CreateIndex
CREATE INDEX "sal_participants_userId_idx" ON "sal_participants"("userId");

-- CreateIndex
CREATE INDEX "sal_part_progress_salId_userId_idx" ON "sal_part_progress"("salId", "userId");

-- CreateIndex
CREATE INDEX "sal_updates_salId_createdAt_idx" ON "sal_updates"("salId", "createdAt");

-- AddForeignKey
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "challenges"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "patterns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_entries" ADD CONSTRAINT "challenge_entries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stitch_alongs" ADD CONSTRAINT "stitch_alongs_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stitch_alongs" ADD CONSTRAINT "stitch_alongs_patternId_fkey" FOREIGN KEY ("patternId") REFERENCES "patterns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_parts" ADD CONSTRAINT "sal_parts_salId_fkey" FOREIGN KEY ("salId") REFERENCES "stitch_alongs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_participants" ADD CONSTRAINT "sal_participants_salId_fkey" FOREIGN KEY ("salId") REFERENCES "stitch_alongs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_participants" ADD CONSTRAINT "sal_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_part_progress" ADD CONSTRAINT "sal_part_progress_partId_salId_fkey" FOREIGN KEY ("partId", "salId") REFERENCES "sal_parts"("id", "salId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_part_progress" ADD CONSTRAINT "sal_part_progress_salId_userId_fkey" FOREIGN KEY ("salId", "userId") REFERENCES "sal_participants"("salId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sal_updates" ADD CONSTRAINT "sal_updates_salId_fkey" FOREIGN KEY ("salId") REFERENCES "stitch_alongs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Not expressible in schema.prisma. The API checks all of these first; the
-- database refuses anything it would have refused in case another writer
-- forgets.
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_dates_check" CHECK ("endsAt" > "startsAt");
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_maxEntriesPerUser_check"
    CHECK ("maxEntriesPerUser" BETWEEN 1 AND 10);
ALTER TABLE "challenges" ADD CONSTRAINT "challenges_text_check"
    CHECK (char_length("title") BETWEEN 1 AND 120
       AND char_length("theme") BETWEEN 1 AND 80
       AND char_length("description") <= 2000);

ALTER TABLE "sal_parts" ADD CONSTRAINT "sal_parts_rows_check"
    CHECK ("index" >= 0 AND "index" < 12 AND "rowStart" >= 0 AND "rowEnd" > "rowStart");
ALTER TABLE "stitch_alongs" ADD CONSTRAINT "stitch_alongs_title_check"
    CHECK (char_length("title") BETWEEN 1 AND 120);
ALTER TABLE "sal_updates" ADD CONSTRAINT "sal_updates_body_length_check"
    CHECK (char_length("body") BETWEEN 1 AND 1000 AND "body" ~ '[^[:space:]]');

-- A user may have at most challenges."maxEntriesPerUser" entries in one
-- challenge. Locking the challenge row serialises concurrent submissions to
-- the same challenge, so two at once cannot both pass the count.
CREATE FUNCTION "challenge_entries_enforce_limit"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    max_entries INTEGER;
    existing INTEGER;
BEGIN
    SELECT "maxEntriesPerUser" INTO max_entries
        FROM "challenges" WHERE "id" = NEW."challengeId" FOR UPDATE;
    IF max_entries IS NULL THEN
        RETURN NEW; -- the foreign key reports the missing challenge
    END IF;
    SELECT count(*) INTO existing FROM "challenge_entries"
        WHERE "challengeId" = NEW."challengeId" AND "userId" = NEW."userId"
          AND "id" <> NEW."id";
    IF existing >= max_entries THEN
        RAISE EXCEPTION 'challenge entry limit reached (% per user)', max_entries
            USING ERRCODE = 'check_violation', CONSTRAINT = 'challenge_entries_limit';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "challenge_entries_enforce_limit"
    BEFORE INSERT OR UPDATE OF "challengeId", "userId" ON "challenge_entries"
    FOR EACH ROW EXECUTE FUNCTION "challenge_entries_enforce_limit"();

-- Parts of a stitch-along unlock in order: no part may unlock before a part
-- with a lower index. Checked against the other parts of the same
-- stitch-along on every insert or date change, at commit (deferred), so a
-- rescheduling transaction may move several parts one row at a time.
CREATE FUNCTION "sal_parts_enforce_order"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM "sal_parts" p
        WHERE p."salId" = NEW."salId" AND p."id" <> NEW."id"
          AND ((p."index" < NEW."index" AND p."unlocksAt" > NEW."unlocksAt")
            OR (p."index" > NEW."index" AND p."unlocksAt" < NEW."unlocksAt"))
    ) THEN
        RAISE EXCEPTION 'stitch-along part % unlocks out of order', NEW."index" + 1
            USING ERRCODE = 'check_violation', CONSTRAINT = 'sal_parts_unlock_order';
    END IF;
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "sal_parts_enforce_order"
    AFTER INSERT OR UPDATE OF "unlocksAt", "index" ON "sal_parts"
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION "sal_parts_enforce_order"();

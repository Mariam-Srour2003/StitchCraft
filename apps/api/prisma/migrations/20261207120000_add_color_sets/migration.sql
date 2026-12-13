-- CreateTable
CREATE TABLE "color_sets" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "craftHint" "PatternType",
    "colors" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "color_sets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "color_sets_userId_idx" ON "color_sets"("userId");

-- AddForeignKey
ALTER TABLE "color_sets" ADD CONSTRAINT "color_sets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

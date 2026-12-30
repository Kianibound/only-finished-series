-- Ending votes (2026-12-30): one vote per user per series from
-- watched-only voters, answering how the ending lands (closed / open /
-- unfinished), how satisfying it was, and whether the journey was
-- worth it. Public percentages/sentence appear only from 10 votes
-- (src/ending-votes/ending-votes.ts).

-- CreateEnum
CREATE TYPE "EndingKind" AS ENUM ('CLOSED', 'OPEN', 'UNFINISHED');

-- CreateEnum
CREATE TYPE "EndingSatisfaction" AS ENUM ('SATISFIED', 'MIXED', 'UNSATISFIED');

-- CreateEnum
CREATE TYPE "JourneyWorth" AS ENUM ('YES', 'MAYBE', 'NO');

-- CreateTable
CREATE TABLE "EndingVote" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "ending" "EndingKind" NOT NULL,
    "satisfaction" "EndingSatisfaction" NOT NULL,
    "worthIt" "JourneyWorth" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EndingVote_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EndingVote_seriesId_idx" ON "EndingVote"("seriesId");

-- CreateIndex
CREATE UNIQUE INDEX "EndingVote_userId_seriesId_key" ON "EndingVote"("userId", "seriesId");

-- AddForeignKey
ALTER TABLE "EndingVote" ADD CONSTRAINT "EndingVote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EndingVote" ADD CONSTRAINT "EndingVote_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

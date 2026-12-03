-- AlterTable
ALTER TABLE "Series" ADD COLUMN     "originCountry" TEXT;

-- CreateTable
CREATE TABLE "Puzzle" (
    "id" SERIAL NOT NULL,
    "number" INTEGER NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "clues" TEXT[],
    "publishAt" TIMESTAMP(3) NOT NULL,
    "closesAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Puzzle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PuzzleAttempt" (
    "id" SERIAL NOT NULL,
    "puzzleId" INTEGER NOT NULL,
    "userId" INTEGER,
    "guestToken" TEXT,
    "turnsUsed" INTEGER NOT NULL DEFAULT 0,
    "hintsOpened" INTEGER NOT NULL DEFAULT 0,
    "solved" BOOLEAN NOT NULL DEFAULT false,
    "points" INTEGER NOT NULL DEFAULT 0,
    "guessLog" JSONB,
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PuzzleAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Puzzle_number_key" ON "Puzzle"("number");

-- CreateIndex
CREATE UNIQUE INDEX "Puzzle_publishAt_key" ON "Puzzle"("publishAt");

-- CreateIndex
CREATE INDEX "Puzzle_publishAt_idx" ON "Puzzle"("publishAt");

-- CreateIndex
CREATE INDEX "PuzzleAttempt_userId_idx" ON "PuzzleAttempt"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "PuzzleAttempt_puzzleId_userId_key" ON "PuzzleAttempt"("puzzleId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "PuzzleAttempt_puzzleId_guestToken_key" ON "PuzzleAttempt"("puzzleId", "guestToken");

-- AddForeignKey
ALTER TABLE "Puzzle" ADD CONSTRAINT "Puzzle_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PuzzleAttempt" ADD CONSTRAINT "PuzzleAttempt_puzzleId_fkey" FOREIGN KEY ("puzzleId") REFERENCES "Puzzle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PuzzleAttempt" ADD CONSTRAINT "PuzzleAttempt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

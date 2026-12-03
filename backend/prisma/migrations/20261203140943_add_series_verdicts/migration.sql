-- CreateTable
CREATE TABLE "SeriesVerdict" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SeriesVerdict_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SeriesVerdict_seriesId_idx" ON "SeriesVerdict"("seriesId");

-- CreateIndex
CREATE UNIQUE INDEX "SeriesVerdict_userId_seriesId_key" ON "SeriesVerdict"("userId", "seriesId");

-- AddForeignKey
ALTER TABLE "SeriesVerdict" ADD CONSTRAINT "SeriesVerdict_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SeriesVerdict" ADD CONSTRAINT "SeriesVerdict_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

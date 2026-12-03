-- CreateTable
CREATE TABLE "WatchedSeries" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "watchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WatchedSeries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WatchedSeries_userId_idx" ON "WatchedSeries"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "WatchedSeries_userId_seriesId_key" ON "WatchedSeries"("userId", "seriesId");

-- AddForeignKey
ALTER TABLE "WatchedSeries" ADD CONSTRAINT "WatchedSeries_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WatchedSeries" ADD CONSTRAINT "WatchedSeries_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

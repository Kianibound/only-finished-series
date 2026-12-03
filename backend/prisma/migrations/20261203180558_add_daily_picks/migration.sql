-- CreateTable
CREATE TABLE "daily_picks" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "dayKey" TEXT NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "previousSeriesId" INTEGER,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "daily_picks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "daily_picks_userId_idx" ON "daily_picks"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "daily_picks_userId_dayKey_key" ON "daily_picks"("userId", "dayKey");

-- AddForeignKey
ALTER TABLE "daily_picks" ADD CONSTRAINT "daily_picks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_picks" ADD CONSTRAINT "daily_picks_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "daily_picks" ADD CONSTRAINT "daily_picks_previousSeriesId_fkey" FOREIGN KEY ("previousSeriesId") REFERENCES "Series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

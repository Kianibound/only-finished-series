-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "ReportAutoVerdict" AS ENUM ('CONFIRMED', 'INCONCLUSIVE');

-- CreateTable
CREATE TABLE "series_reports" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "tmdbId" INTEGER NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "autoVerdict" "ReportAutoVerdict" NOT NULL DEFAULT 'INCONCLUSIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "series_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "series_reports_status_idx" ON "series_reports"("status");

-- CreateIndex
CREATE INDEX "series_reports_tmdbId_idx" ON "series_reports"("tmdbId");

-- CreateIndex
CREATE UNIQUE INDEX "series_reports_userId_tmdbId_key" ON "series_reports"("userId", "tmdbId");

-- AddForeignKey
ALTER TABLE "series_reports" ADD CONSTRAINT "series_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "series_reports" ADD CONSTRAINT "series_reports_tmdbId_fkey" FOREIGN KEY ("tmdbId") REFERENCES "Series"("tmdbId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "Series" ADD COLUMN "hidden" BOOLEAN NOT NULL DEFAULT false;

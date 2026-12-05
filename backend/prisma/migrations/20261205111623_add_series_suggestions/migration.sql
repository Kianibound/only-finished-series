-- CreateEnum
CREATE TYPE "SuggestionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "series_suggestions" (
    "id" SERIAL NOT NULL,
    "nameNormalized" TEXT NOT NULL,
    "nameTitle" TEXT NOT NULL,
    "tmdbRef" TEXT,
    "endYear" INTEGER,
    "email" TEXT NOT NULL,
    "status" "SuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "resolvedTmdbId" INTEGER,
    "importedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "ip" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "series_suggestions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "series_suggestions_status_idx" ON "series_suggestions"("status");

-- CreateIndex
CREATE INDEX "series_suggestions_nameNormalized_idx" ON "series_suggestions"("nameNormalized");

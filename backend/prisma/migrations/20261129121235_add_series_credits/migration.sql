-- CreateEnum
CREATE TYPE "CreditRole" AS ENUM ('CAST', 'DIRECTOR', 'WRITER', 'CREATOR');

-- CreateTable
CREATE TABLE "Credit" (
    "id" SERIAL NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "personTmdbId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "role" "CreditRole" NOT NULL,
    "character" TEXT,
    "order" INTEGER,
    "profilePath" TEXT,

    CONSTRAINT "Credit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Credit_seriesId_personTmdbId_role_key" ON "Credit"("seriesId", "personTmdbId", "role");

-- AddForeignKey
ALTER TABLE "Credit" ADD CONSTRAINT "Credit_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

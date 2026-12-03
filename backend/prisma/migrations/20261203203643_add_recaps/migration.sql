-- CreateEnum
CREATE TYPE "RecapPeriod" AS ENUM ('MONTHLY', 'YEARLY');

-- CreateTable
CREATE TABLE "recaps" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "periodType" "RecapPeriod" NOT NULL,
    "periodKey" TEXT NOT NULL,
    "stats" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recaps_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "recaps_userId_idx" ON "recaps"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "recaps_userId_periodType_periodKey_key" ON "recaps"("userId", "periodType", "periodKey");

-- AddForeignKey
ALTER TABLE "recaps" ADD CONSTRAINT "recaps_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

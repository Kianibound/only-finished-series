-- CreateTable
CREATE TABLE "watch_goals" (
    "id" SERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "target" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "watch_goals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "watch_goals_userId_idx" ON "watch_goals"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "watch_goals_userId_year_key" ON "watch_goals"("userId", "year");

-- AddForeignKey
ALTER TABLE "watch_goals" ADD CONSTRAINT "watch_goals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateEnum
CREATE TYPE "ReportReason" AS ENUM ('CANCELED_NOT_ENDED', 'STATUS_TBD', 'MORE_SEASONS_COMING', 'NEW_EPISODES_AIRING', 'OTHER');

-- AlterTable: guest reports (userId becomes optional), selectable reason and
-- a required reporter email. Existing reports predate the reason picker, so
-- they keep the OTHER default; their email is backfilled from the account.
ALTER TABLE "series_reports" ADD COLUMN "reason" "ReportReason" NOT NULL DEFAULT 'OTHER';
ALTER TABLE "series_reports" ADD COLUMN "email" TEXT;

UPDATE "series_reports" AS report
SET "email" = lower(trim(account."email"))
FROM "User" AS account
WHERE account."id" = report."userId";

-- Two legacy accounts whose emails differ only by case could collide on the
-- normalized (email, tmdbId) uniqueness below; keep the earliest report.
DELETE FROM "series_reports" AS duplicate
USING "series_reports" AS kept
WHERE duplicate."email" = kept."email"
  AND duplicate."tmdbId" = kept."tmdbId"
  AND duplicate."id" > kept."id";

ALTER TABLE "series_reports" ALTER COLUMN "email" SET NOT NULL;
ALTER TABLE "series_reports" ALTER COLUMN "userId" DROP NOT NULL;

-- CreateIndex: one report per (series, email) — covers guests; the existing
-- (userId, tmdbId) unique index still covers logged-in users who change
-- the email they report with. Postgres treats NULL userIds as distinct, so
-- guest rows never collide on the user index.
CREATE UNIQUE INDEX "series_reports_email_tmdbId_key" ON "series_reports"("email", "tmdbId");

-- AlterTable: "watched before" marks carry no date. Existing fresh = false
-- rows only have the mark-creation timestamp, which is not a watch date,
-- so it is cleared; fresh = true / legacy rows keep their real date.
ALTER TABLE "WatchedSeries" ALTER COLUMN "watchedAt" DROP NOT NULL;

UPDATE "WatchedSeries" SET "watchedAt" = NULL WHERE "fresh" = false;

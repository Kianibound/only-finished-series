-- Worth-watching score + episode ratings chart (2026-12-28).
-- Series gains the exact IMDb id (from TMDB external_ids), IMDb
-- rating/votes (local title.ratings dataset), and the stored score
-- pair: externalScore (IMDb+TMDB Bayesian blend) and worthScore
-- (external blended with site votes). Formula + constants live in
-- backend/src/worth-score/worth-score.ts (prior mean C = 7.0,
-- TMDB prior weight m = 250, site-vote weight W = 25).
-- EpisodeRating holds per-episode IMDb ratings (numbers only, no
-- episode titles) for the detail-page chart.

-- AlterTable
ALTER TABLE "Series" ADD COLUMN "imdbId" TEXT;
ALTER TABLE "Series" ADD COLUMN "imdbRating" DOUBLE PRECISION;
ALTER TABLE "Series" ADD COLUMN "imdbVotes" INTEGER;
ALTER TABLE "Series" ADD COLUMN "externalScore" DOUBLE PRECISION;
ALTER TABLE "Series" ADD COLUMN "worthScore" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "EpisodeRating" (
    "id" SERIAL NOT NULL,
    "seriesId" INTEGER NOT NULL,
    "seasonNumber" INTEGER NOT NULL,
    "episodeNumber" INTEGER NOT NULL,
    "rating" DOUBLE PRECISION NOT NULL,
    "votes" INTEGER NOT NULL,

    CONSTRAINT "EpisodeRating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Series_imdbId_key" ON "Series"("imdbId");
CREATE INDEX "Series_worthScore_idx" ON "Series"("worthScore");
CREATE UNIQUE INDEX "EpisodeRating_seriesId_seasonNumber_episodeNumber_key" ON "EpisodeRating"("seriesId", "seasonNumber", "episodeNumber");
CREATE INDEX "EpisodeRating_seriesId_idx" ON "EpisodeRating"("seriesId");

-- AddForeignKey
ALTER TABLE "EpisodeRating" ADD CONSTRAINT "EpisodeRating_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "Series"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Initial score for every existing series from the TMDB numbers
-- already stored, so no series is left scoreless between this
-- migration and the IMDb backfill run. TMDB-only Bayesian rating:
--   external = (v / (v + 250)) * R + (250 / (v + 250)) * 7.0
-- worthScore blends in any existing site votes:
--   worth = (external * 25 + voteSum) / (25 + voteCount)
-- Series with no TMDB votes keep NULL (honest "no rating data yet");
-- the backfill script fills IMDb data and recomputes everything.
UPDATE "Series" AS s
SET
    "externalScore" = (s."voteCount"::double precision / (s."voteCount" + 250)) * s."voteAverage"
        + (250.0 / (s."voteCount" + 250)) * 7.0,
    "worthScore" = (
        (
            (s."voteCount"::double precision / (s."voteCount" + 250)) * s."voteAverage"
            + (250.0 / (s."voteCount" + 250)) * 7.0
        ) * 25 + COALESCE(v."voteSum", 0)
    ) / (25 + COALESCE(v."voteCount", 0))
FROM (
    SELECT "seriesId", SUM("score")::double precision AS "voteSum", COUNT(*)::integer AS "voteCount"
    FROM "SeriesVerdict"
    GROUP BY "seriesId"
) AS v
WHERE v."seriesId" = s."id"
  AND s."voteCount" > 0
  AND s."voteAverage" > 0;

UPDATE "Series" AS s
SET
    "externalScore" = (s."voteCount"::double precision / (s."voteCount" + 250)) * s."voteAverage"
        + (250.0 / (s."voteCount" + 250)) * 7.0,
    "worthScore" = (s."voteCount"::double precision / (s."voteCount" + 250)) * s."voteAverage"
        + (250.0 / (s."voteCount" + 250)) * 7.0
WHERE s."externalScore" IS NULL
  AND s."voteCount" > 0
  AND s."voteAverage" > 0;

-- Site votes but no TMDB votes: prior-mean blend (weight 5), matching
-- blendSiteVotes() when there is no external data.
UPDATE "Series" AS s
SET "worthScore" = (7.0 * 5 + v."voteSum") / (5 + v."voteCount")
FROM (
    SELECT "seriesId", SUM("score")::double precision AS "voteSum", COUNT(*)::integer AS "voteCount"
    FROM "SeriesVerdict"
    GROUP BY "seriesId"
) AS v
WHERE v."seriesId" = s."id"
  AND s."worthScore" IS NULL;

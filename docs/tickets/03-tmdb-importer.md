# 03: TMDB importer script

**What to build:** A CLI script (`npm run import`) that pulls ended series
from TMDB and stores them in the database — the only way data enters the site.
End to end: run the script with a TMDB key → ~100–200 ended series appear in
the DB with genres, networks, seasons and poster paths.

**Blocked by:** 01: Repo + project skeleton.

**Status:** ready-for-agent

**Files (intended locations, per design §6, §10):**
- `backend/src/import/` — import module + standalone script
  (`npm run import`)
- `backend/prisma/schema.prisma` (models already exist from 01; no new models)

**Source:** design §4, §6.

- [ ] `npm run import` runs from the CLI (not an HTTP endpoint) and finishes
  without errors
- [ ] Uses TMDB discover with `with_status=3` (Ended), `language=fa-IR`,
  sorted by popularity; takes the first 100–200 series
- [ ] Stores title, originalTitle, Persian title/overview where TMDB has
  them, type, status `ENDED`, first/last air year, season + episode counts,
  `voteAverage`/`voteCount`, `posterPath`/`backdropPath` (TMDB paths only —
  no image downloads)
- [ ] Type mapping: TMDB type 2 → `MINISERIES`, 4 → `SERIES`; any other type
  is skipped and logged (see README note 8)
- [ ] Stores genres and networks as relations (Genre/Network rows, reused by
  slug/name, no duplicates)
- [ ] Stores one Season row per season (seasonNumber, episodeCount, airDate,
  posterPath); episodes are counts only — no Episode model
- [ ] Re-running the import updates existing series (matched by `tmdbId`)
  instead of duplicating them
- [ ] The TMDB key comes from env (`TMDB_API_KEY`) and never appears in code
  or git
- [ ] A few unit tests for the mapping (TMDB response → Prisma data),
  especially the type mapping and the Persian-title fallback (null → show
  original title)

**Do NOT:**
- No manual data entry; no HTTP endpoint for importing.
- No downloading posters.
- No importing running or cancelled series.
- No user star-ratings data.
- No auto-import of mismatched series — the TVmaze agreement gate is added
  in ticket 04; do not run a production import until 04 is done.

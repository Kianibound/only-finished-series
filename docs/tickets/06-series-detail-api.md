# 06: Series detail API

**What to build:** One endpoint that returns everything the detail page needs
for a single series, looked up by its TMDB id. End to end:
`GET /series/1396` returns Breaking Bad with its seasons.

**Blocked by:** 03: TMDB importer script.

**Status:** ready-for-agent

**Files (intended locations, per design §5, §10):**
- `backend/src/series/` — detail handler in the series module

**Source:** design §5 (series — public), §4.

- [ ] `GET /series/:id` looks the series up by `tmdbId` (the public key —
  the internal autoincrement id never leaves the server) and returns title,
  Persian title, overviews, type, years, season/episode counts, rating
  (`voteAverage`/`voteCount`), poster/backdrop paths, genres, networks, and
  the seasons list (seasonNumber, episodeCount, airDate, posterPath)
- [ ] An unknown id returns 404
- [ ] The response includes everything the detail page needs in one call
  (no second round-trip)

**Do NOT:**
- No comments in this response (comments have their own endpoint, 08).
- No watchlist state in this response (the frontend checks the watchlist
  separately when logged in).
- No episode-level data.

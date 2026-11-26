# 05: Series API (list / search / filter / sort / paginate)

**What to build:** The public series list API: search, filter, sort and
pagination, plus the genre and network lists the filter UI needs. End to end:
with imported data in the DB, `GET /series` returns a page of ended series
and the filters narrow it.

**Blocked by:** 03: TMDB importer script. (Only verified series are ever in
the DB — mismatches are never inserted, see 04.)

**Status:** ready-for-agent

**Files (intended locations, per design §5, §10):**
- `backend/src/series/` — module, controller, service, query DTOs with
  `class-validator`

**Source:** design §5 (series — public).

- [ ] `GET /series` supports `q` (text search), `genre` (slug, repeatable),
  `network` (slug, repeatable), `type` (`SERIES` | `MINISERIES`), `year`
  (first-air year), `minRating` (0–10), `sort` (`popular` | `rating` |
  `newest` | `oldest`), `page` (default 1), `limit` (default 20, max 50)
- [ ] Responses are paginated with total count and page info; a `limit`
  above 50 is clamped to 50
- [ ] `GET /series/genres` and `GET /series/networks` return the lists for
  the filter UI (only genres/networks that have at least one series)
- [ ] Only `ENDED` series are ever returned
- [ ] Invalid query values (e.g. `minRating` 99, unknown `sort`) return 400
  with a clear message, not a 500
- [ ] A few unit tests for the filter/sort mapping in the service

**Do NOT:**
- No auth on these endpoints — the list is public.
- No user ratings, no recommendations, no per-episode data.
- No changes to the importer or the schema.

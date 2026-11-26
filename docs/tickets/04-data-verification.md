# 04: Data verification (TVmaze cross-check + review list)

**What to build:** Before any series is stored, its key fields are
cross-checked against TVmaze; only agreeing series are imported, and every
disagreement lands in a review list for the user (the admin) to resolve.
End to end: run the import → agreeing series are stored, disagreeing ones
are skipped and listed with both values side by side.

**Blocked by:** 03: TMDB importer script.

**Status:** ready-for-agent

**Files (intended locations, per design §6):**
- `backend/src/import/` — verification step inside the import flow (extends
  the script from 03)
- Review list: a simple file/log, e.g. `backend/data/import-review.md`
  (append-only; never wiped by a re-run)

**Source:** design §6, §13.2 (user is the admin who resolves mismatches).

- [ ] For each candidate series the importer fetches the TVmaze record and
  compares status, season count, episode count, first air year
- [ ] A series is inserted only when TMDB and TVmaze agree on all four fields
- [ ] On disagreement the series is NOT inserted; the review list gains one
  entry with the TMDB value and the TVmaze value side by side, plus the
  `tmdbId` and title
- [ ] OMDb is consulted only as a tiebreaker when TMDB and TVmaze disagree
  (free key via env `OMDB_API_KEY`, 1,000 calls/day — never called for every
  series)
- [ ] A re-run of the import does not duplicate review-list entries for the
  same series
- [ ] A unit test proves a disagreeing series is skipped and listed, and an
  agreeing series is stored

**Do NOT:**
- No auto-import of mismatches, ever.
- No review UI in the app — the review list is a file the user reads.
- No manual per-comment-style review process.
- No calling OMDb for every series.

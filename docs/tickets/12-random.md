# 12: Random-series button

**What to build:** A "suggest me a series" button on the home and detail
pages that takes the visitor to a random finished series. End to end: click
the button → land on a random series' detail page; clicking again gives a
different series.

**Blocked by:** 03: TMDB importer script; 09: Frontend home page;
10: Frontend series detail page.

**Status:** ready-for-agent

**Files (intended locations, per design §3, §5, §9):**
- `backend/src/series/` — `GET /series/random` in the series module
- `frontend/src/app/page.tsx` (home) and
  `frontend/src/app/series/[slug]/page.tsx` (detail) — the button
- `frontend/src/app/random/page.tsx` — shareable route that redirects to a
  random series' detail page

**Source:** design §3, §5 (`GET /series/random`).

- [ ] `GET /series/random` returns one random `ENDED` series; it accepts the
  same filters as `GET /series` (genre, type, minRating) so "random comedy"
  works
- [ ] The home page and the detail page both have a random button that
  navigates to a random series' detail page
- [ ] A shareable `/random` route redirects to a random series' detail page
- [ ] Two clicks in a row usually give different series (no fixed "first"
  result)

**Do NOT:**
- No "random" that ignores the filters when filters are passed.
- No storing random history, no "recently suggested" list.

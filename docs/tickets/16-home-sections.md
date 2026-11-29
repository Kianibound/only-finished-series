# 16: Home page sections (rails)

**What to build:** Curated horizontal rows ("rails") on the home page — Most Popular, Top Rated, Rating 8+, Best Miniseries, Recently Ended, Hidden Gems. Each row shows a few poster cards that scroll left/right with arrow buttons on desktop and finger swipe on mobile, plus a "more" button that opens a dedicated page for that category with infinite scroll. End to end: open home → rows are visible → scroll a row sideways → click "more" on a row → the full category page loads with infinite scroll.

**Blocked by:** 05: Series list API; 09: Frontend home page.

**Status:** ready-for-agent

**Files (intended locations, per design §3, §5, §9):**

- `backend/src/series/` — add `minVotes` to the series list query (minimum vote count)
- `frontend/src/components/` — shared rail component (horizontal scroll row with arrows)
- `frontend/src/app/page.tsx` — the rows on the home page
- `frontend/src/app/browse/page.tsx` — one shared category page driven by query params (or one page per category, as fits the codebase)

**Source:** design §3, §5, §9. New scope, agreed with the user 2026-11-29 (not in the original design doc).

- [ ] Home page shows these rows, in this order: Most Popular (sort=popular), Top Rated (sort=rating + minVotes), Rating 8+ (minRating=8), Best Miniseries (type=MINISERIES + sort=rating), Recently Ended (sort=newest), Hidden Gems (rating high + vote count below the Top Rated threshold)
- [ ] Rows sit above the main poster grid (below the hero), because the grid's infinite scroll makes anything below it unreachable; rows show fixed curated lists, independent of the search/filter controls
- [ ] Each row scrolls horizontally with arrow buttons on desktop and finger swipe on mobile; cards reuse the poster card from 09
- [ ] Each row has a "more" button that opens a dedicated page showing that full category with infinite scroll
- [ ] The Rating 8+ "more" page offers threshold chips (7.5 / 8 / 9)
- [ ] A row with too few series (fewer than 5) is merged into the closest row or hidden — checked against the real data (about 180 series in the DB)
- [ ] Top Rated uses a minimum vote count picked from the real data, so a series with only a couple of votes cannot top the list

**Do NOT:**

- No separate 7.5 or 9 rows on the home page.
- No "most viewed" row — there is no view data; popularity is the proxy.
- No awards row (no awards data).
- No trending row (needs a new TMDB trending sync — out of scope).
- No view counting (no per-series view tracking yet).
- No change to the home page search/filters or the detail page.

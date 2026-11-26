# 07: Watchlist API

**What to build:** A logged-in user can save series to a watchlist, list it,
and remove series. End to end: log in → add a series → it appears in
`GET /watchlist` → remove it → it is gone.

**Blocked by:** 02: Auth; 03: TMDB importer script.

**Status:** ready-for-agent

**Files (intended locations, per design §5, §10):**
- `backend/src/watchlist/` — module, controller, service, DTOs

**Source:** design §5 (watchlist), §4 (`WatchlistItem`, unique
userId+seriesId), §7.

- [ ] `POST /watchlist` with `{ seriesId }` (`tmdbId`) adds the series for
  the logged-in user; adding the same series twice returns 409 (the
  `@@unique([userId, seriesId])` constraint must never create a second row)
- [ ] `GET /watchlist` returns only the caller's items, paginated, newest
  first (`page`/`limit`, same convention as `/series`)
- [ ] `DELETE /watchlist/:seriesId` removes only the caller's own item;
  removing a series that is not on the list returns 404
- [ ] All three endpoints return 401 without a login; a user can never see
  or change another user's watchlist
- [ ] Adding a series that does not exist returns 404
- [ ] A few unit tests for the service (duplicate add, cross-user isolation)

**Do NOT:**
- No public watchlists, no sharing.
- No sorting beyond newest first.
- No changes to the auth flow.

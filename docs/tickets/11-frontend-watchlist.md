# 11: Frontend watchlist page

**What to build:** The logged-in user's watchlist page: their saved series
as a poster grid, with remove. End to end: log in → save a series from its
detail page → open `/watchlist` → the series is there → remove it → it
disappears.

**Blocked by:** 02: Auth; 07: Watchlist API.

**Status:** ready-for-agent

**Files (intended locations, per design §9, §10):**
- `frontend/src/app/watchlist/page.tsx` — watchlist page
- Reuses the poster card from 09

**Source:** design §3, §5, §9.

- [ ] `/watchlist` shows only the logged-in user's saved series (poster
  grid), paginated
- [ ] A logged-out visitor is sent to the login page (with a Persian
  explanation), not shown an empty list
- [ ] Removing a series updates the page immediately
- [ ] An empty watchlist shows a clear Persian message with a link back home

**Do NOT:**
- No public watchlists, no sharing.
- No sorting beyond the API order (newest first).
- No detail-page work (ticket 10).

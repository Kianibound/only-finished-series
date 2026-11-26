# 10: Frontend series detail page

**What to build:** The series detail page at `/series/<slug>-<tmdbId>`:
poster, synopsis, seasons, rating, comments, add-to-watchlist. A stale slug
301-redirects to the canonical URL. End to end: open
`/series/breaking-bad-1396` → the full series renders → post a comment →
it appears → save to watchlist → the button shows "saved".

**Blocked by:** 06: Series detail API; 07: Watchlist API; 08: Comments API.

**Status:** ready-for-agent

**Files (intended locations, per design §9, §10, §13.4):**
- `frontend/src/app/series/[slug]/page.tsx` — detail page (server-rendered;
  see 13 for meta/JSON-LD)
- `frontend/src/components/` — season list, comment list + form, watchlist
  button
- TMDB attribution on the page

**Source:** design §3, §5, §9, §13.4 (URL scheme), §14 (SSR).

- [ ] `/series/breaking-bad-1396` renders the series from
  `GET /series/:id` (`tmdbId` parsed from the end of the URL): poster,
  Persian title + original title, synopsis, seasons with episode counts,
  TMDB rating with vote count
- [ ] The slug comes from the English original title (latin characters); if
  the slug would be empty (non-Latin original title), the URL falls back to
  `/series/series-<tmdbId>`
- [ ] A stale slug (right id, wrong slug) 301-redirects to the canonical
  slug URL
- [ ] Comments list + post form (login required to post; reading is public);
  posting shows the comment immediately
- [ ] "Add to watchlist" button (login required) toggles to a "saved" state;
  removing works from here too
- [ ] An unknown `tmdbId` shows a Persian 404 page, not a crash
- [ ] TMDB attribution visible on the page

**Do NOT:**
- No random button here (ticket 12 adds it to this page).
- No user star-ratings, no episode pages.
- No editing comments; no deleting other users' comments (delete own only;
  admin delete is API-level, 08).

# 09: Frontend home page

**What to build:** The home page — a visitor can search, filter, sort and
page through finished series on a poster grid, in Persian RTL dark theme.
End to end: open `/` → posters load → type a title → the grid narrows → pick
a genre and a network → the grid narrows again.

**Blocked by:** 05: Series API.

**Status:** ready-for-agent

**Files (intended locations, per design §9, §10):**
- `frontend/src/app/page.tsx` — home page
- `frontend/src/components/` — poster card, filters, pagination
- `frontend/src/lib/api-client.ts` — calls to `GET /series`, `/series/genres`,
  `/series/networks`
- TMDB attribution in the footer

**Source:** design §1 (core promise), §3, §6 (attribution), §9.

- [ ] Home shows the search bar, genre and network filters, type
  (series/miniseries), year and minimum-rating filters, sort control, and a
  poster grid with pagination
- [ ] Every control calls `GET /series` with the matching query params; the
  URL reflects the current filters (shareable link)
- [ ] Posters load from the TMDB CDN at the right size with lazy loading; a
  missing poster shows a placeholder, never a broken image
- [ ] The page is Persian, RTL, dark theme; the headline states the promise
  (only finished series)
- [ ] TMDB attribution ("This product uses the TMDB API but is not endorsed
  or certified by TMDB" + logo) is visible on the page
- [ ] Empty results show a clear Persian message, not a blank page

**Do NOT:**
- No login wall on this page; browsing is public.
- No user ratings, no recommendations, no "where to watch".
- No detail-page work (ticket 10); no random button here (ticket 12).

# 13: SEO (meta, JSON-LD, sitemap, robots.txt)

**What to build:** Series pages are server-rendered with unique meta, OG /
Twitter cards, JSON-LD, a sitemap of all series pages, and robots.txt — so
search engines see the full content. End to end: fetch a series page's HTML
→ it contains the title, description, OG tags and JSON-LD; fetch
`/sitemap.xml` → it lists every series page.

**Blocked by:** 09: Frontend home page; 10: Frontend series detail page.

**Status:** ready-for-agent

**Files (intended locations, per design §14):**
- `frontend/src/app/series/[slug]/page.tsx` — per-page metadata + JSON-LD
  (extends the page from 10)
- `frontend/src/app/sitemap.ts` (or sitemap.xml route) + a regeneration
  script, e.g. `frontend/scripts/sitemap.mjs` run as `npm run sitemap`
- `frontend/public/robots.txt`

**Source:** design §14.

- [ ] Every series page has a unique `<title>` and description (Persian
  where TMDB has it), Open Graph + Twitter cards with the poster image
- [ ] JSON-LD `TVSeries` structured data on every series page (name, genre,
  `numberOfSeasons`, `aggregateRating`)
- [ ] `sitemap.xml` lists every series page at its canonical slug+id URL;
  `robots.txt` allows crawling and points at the sitemap
- [ ] The sitemap is regenerated whenever the import runs (see note) and on
  deploy (15)
- [ ] Canonical URL on each series page is the slug+id URL; stale slugs 301
  (already in 10)
- [ ] Posters use the TMDB CDN at the right size with lazy loading; the home
  page stays fast (no full-size posters in the grid)

**Do NOT:**
- No English-only meta when Persian text exists.
- No sitemap entries for non-series pages beyond home/watchlist/login.
- No keyword stuffing.

**Note:** the design says the sitemap is "regenerated on import", but the
importer (backend CLI) and the sitemap (frontend) live in different apps.
Mechanism defined here: a frontend script (`npm run sitemap`) that fetches
the full series list from `GET /series` and writes `sitemap.xml`; the import
runbook (03) and the deploy (15) both run it after an import.

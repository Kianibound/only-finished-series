# Project 2 — Tickets: Finished TV Series Reference Site

Source of truth: `../project2-design.md` (approved by the user 2026-11-26).
Format: Matt Pocock `to-tickets` — tracer-bullet vertical slices, each declaring
its blocking edges. One file per ticket; work the **frontier** (any ticket whose
blockers are all done), one ticket at a time: implement → check → review together
→ commit → next ticket.

These files were staged here until the repo existed. The user has created the
empty GitHub repo; ticket 01 no longer creates it — it builds the skeleton in
the existing repo. In the repo, the tickets live at `docs/tickets/` and the
design doc at `docs/project2-design.md`.

## How to work a ticket

1. Read the ticket file and the referenced design-doc sections.
2. Implement it with opencode (one ticket per session; clear context between tickets).
3. Run the checks in the ticket (lint, typecheck, tests, manual check).
4. Review together, in simple terms, before committing.
5. Small commit with a clear message, then move to the next ready ticket.

## Rules that apply to every ticket

- Strict TypeScript (`strict: true`, no `any`).
- ESLint + Prettier on every file (enforced by the pre-commit hook from 01).
- One NestJS module per feature; thin controllers (routing + validation only);
  logic in services; DTOs + `class-validator` on every input.
- JWT access (short-lived) + refresh, both as httpOnly cookies; never in
  localStorage.
- Frontend: Persian, RTL, dark theme, poster grid.
- TMDB attribution on the site (see 09 and 10).
- No manual data collection — the importer (03/04) is the only way data enters.
- Small commits with clear messages; README kept up to date.
- `tdd` for core services (auth, import mapping, series filtering); a few unit
  tests, not a test-suite project. `code-review` after each piece.

## Ticket list (in dependency order)

| # | Ticket | Blocked by | Delivers |
|---|--------|------------|----------|
| 01 | Repo + skeleton | None | GitHub repo, NestJS + Next.js apps boot, Prisma schema, lint/pre-commit |
| 02 | Auth | 01 | Register/login with JWT cookies, guards, login/register pages |
| 03 | TMDB importer | 01 | CLI import of ~100–200 ended series from TMDB |
| 04 | Data verification | 03 | TVmaze cross-check; mismatches go to a review list, never auto-imported |
| 05 | Series API | 03 | List/search/filter/sort/paginate + genre & network lists |
| 06 | Series detail API | 03 | One series with seasons, looked up by TMDB id |
| 07 | Watchlist API | 02, 03 | Save/list/remove watchlist items (account required) |
| 08 | Comments API | 02, 03 | Read/post/delete comments (posting needs an account) |
| 09 | Frontend home | 05 | Home page: search, filters, poster grid, pagination |
| 10 | Frontend detail | 06, 07, 08 | Series page at `/series/<slug>-<tmdbId>` with comments + watchlist |
| 11 | Frontend watchlist | 02, 07 | Watchlist page for the logged-in user |
| 12 | Random | 03, 09, 10 | Random-series endpoint + button on home and detail |
| 13 | SEO | 09, 10 | Meta + OG/Twitter cards, JSON-LD, sitemap, robots.txt |
| 14 | Monitoring + logging | 01 | Structured logs, health endpoints, Sentry, security baseline |
| 15 | Deploy | 09, 10, 11, 12, 13, 14 | Live on Vercel + Hetzner VPS + Neon, monitored, smoke-tested |

## Open questions / flags (from the design doc)

These were unclear, contradictory, or missing in the design doc. Each ticket
notes the decision taken; the user can overrule any of them.

1. **Backend domain for HTTPS.** Caddy automatic HTTPS needs a domain name
   pointing at the VPS, and the design doc names none. Ticket 15 is blocked
   on having a domain (or free subdomain) for the backend. Without one, the
   HTTPS frontend cannot call a plain-HTTP backend.
2. **No `role` on User.** The design schema has no admin flag, but §13.2 says
   the user is the admin who deletes abusive comments. Ticket 01 adds
   `User.role` (`USER` | `ADMIN`, default `USER`); ticket 08 lets an ADMIN
   delete any comment.
3. **"5 features" lists 6.** §3 says "MVP only (5)" then lists 6 items
   (search, detail, auth, watchlist, random, comments). Treated as 6; nothing
   cut.
4. **"Rating" in the feature list** means displaying TMDB's community score,
   not user star-ratings (deferred per §7). Tickets use TMDB's
   `voteAverage`/`voteCount` only.
5. **Which id is public.** The schema has both an internal autoincrement `id`
   and a unique `tmdbId`. Tickets use `tmdbId` as the public key everywhere
   (detail URL, watchlist, comments); the internal `id` never leaves the
   server.
6. **Random filters.** §5 says `GET /series/random` is "optionally filtered"
   without saying by what. Ticket 12 accepts the same filters as
   `GET /series` (genre, type, minRating).
7. **Non-Latin original titles.** Slugs come from the English original title,
   but some original titles are non-Latin, so slugifying can produce an empty
   slug. Ticket 10 falls back to `/series/series-<tmdbId>`.
8. **TMDB types beyond Scripted/Miniseries.** The design maps TMDB type 2 →
   MINISERIES and 4 → SERIES. Other types (Documentary, Reality, Talk Show…)
   are skipped and logged in MVP (ticket 03).
9. **Sitemap regeneration.** §14 says the sitemap is "regenerated on import",
   but the importer (backend CLI) and the sitemap (frontend) live in different
   apps. Ticket 13 defines the mechanism: a frontend script
   (`npm run sitemap`) that fetches the series list from the API.
10. **Access token transport.** §5/§8 say access + refresh tokens; the exact
    transport for the access token is not pinned down. Tickets put both tokens
    in httpOnly cookies (same pattern as the blog).
11. **Admin vs "owner only".** §5 says comment delete is "owner only", but
    §13.2 makes the user an admin who deletes abusive comments. Ticket 08:
    owner OR admin may delete.

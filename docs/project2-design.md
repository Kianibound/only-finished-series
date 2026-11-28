# Project 2 — Finished TV Series Reference Site: Design Document

**Status:** Draft — pending user approval (2026-11-25)
**Owner:** Ehsan (backend intern/junior portfolio project)
**Related:** 8-week plan, weeks 3–5 (`plan-8-weeks.md`)

---

## 1. Goal and core promise

**Goal:** A public reference site where people can find a TV series to watch without the pain of unfinished shows — plus a clean, defensible backend portfolio project.

**Core promise (the homepage headline): ONLY finished series.**
Every series listed is complete. No "waiting for next season", no cancelled-on-a-cliffhanger.
If a series is still running, it is not on the site.

---

## 2. Tech stack

| Layer       | Choice                                                                             | Why (one line)                                                                                        |
| ----------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Backend     | NestJS + TypeScript                                                                | Same stack as the blog — no new learning curve; the standard backend stack for the jobs he targets.   |
| Data        | Prisma + PostgreSQL (Neon)                                                         | Type-safe DB access; Neon already proven on the blog.                                                 |
| Frontend    | Next.js + Tailwind, English LTR                                                    | Same stack as the blog; the product UI is English and left-to-right.                                  |
| Auth        | JWT (access + refresh)                                                             | Same pattern as the blog; stateless and simple.                                                       |
| Data source | TMDB API + importer script                                                         | Free, legal, structured series data — no manual collection.                                           |
| Hosting     | Frontend: Vercel (free). Backend: cheap paid VPS (~€4/mo Hetzner) + Docker + Caddy | Free tiers sleep — bad for a shared link; a small VPS is cheap, always-on, and handles viral traffic. |
| Tests       | A few unit tests for core services                                                 | Enough to prove quality; not a test-suite project.                                                    |

---

## 3. Features — MVP only (5)

1. **Search + filter + sort + pagination** — by text, genre, year, minimum rating, type (series vs miniseries), network (Netflix, HBO, Apple TV+, Disney+, Amazon, BBC, …).
2. **Series detail page** — synopsis, seasons, episode counts, rating, poster.
3. **Auth** — register / login (email + password).
4. **Watchlist (bookmark)** — save series to watch later. Account required.
5. **Random-series button** — "suggest me a series" (shareable, fun).
6. **Comments** — on a series page. Account required.

**Later (NOT MVP):** genre-based recommendations, comment-moderation extras, "where to watch".

---

## 4. Data model (Prisma sketch)

```prisma
model Series {
  id             Int      @id @default(autoincrement())
  tmdbId         Int      @unique
  title          String
  originalTitle  String
  persianTitle   String?  // optional Persian title; not populated by the en-US importer
  overview       String   @db.Text
  overviewFa     String?  @db.Text // optional Persian overview; not populated by the en-US importer
  type           SeriesType // SERIES | MINISERIES
  status         String   @default("ENDED") // MVP lists ENDED only
  firstAirYear   Int?
  lastAirYear    Int?
  seasonCount    Int
  episodeCount   Int
  voteAverage    Float
  voteCount      Int
  posterPath     String?  // TMDB image path, not a downloaded file
  backdropPath   String?
  genres         Genre[]
  networks       Network[]
  seasons        Season[]
  watchlistItems WatchlistItem[]
  comments       Comment[]
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
}

enum SeriesType {
  SERIES
  MINISERIES
}

model Season {
  id           Int     @id @default(autoincrement())
  seriesId     Int
  series       Series  @relation(fields: [seriesId], references: [id], onDelete: Cascade)
  seasonNumber Int
  episodeCount Int
  airDate      DateTime?
  posterPath   String?

  @@unique([seriesId, seasonNumber])
}

// Episode is NOT a model in MVP — episode counts only, no per-episode pages.

model Genre {
  id     Int      @id @default(autoincrement())
  name   String   @unique
  slug   String   @unique
  series Series[]
}

model Network {
  id       Int      @id @default(autoincrement())
  tmdbId   Int      @unique
  name     String   @unique
  slug     String   @unique
  logoPath String?
  series   Series[]
}

model User {
  id           Int      @id @default(autoincrement())
  email        String   @unique
  passwordHash String
  name         String?
  createdAt    DateTime @default(now())
  watchlist    WatchlistItem[]
  comments     Comment[]
}

model WatchlistItem {
  id        Int      @id @default(autoincrement())
  userId    Int
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  seriesId  Int
  series    Series   @relation(fields: [seriesId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())

  @@unique([userId, seriesId])
}

model Comment {
  id        Int      @id @default(autoincrement())
  userId    Int
  user      User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  seriesId  Int
  series    Series   @relation(fields: [seriesId], references: [id], onDelete: Cascade)
  body      String   @db.Text
  createdAt DateTime @default(now())
}
```

**Genre and Network are relations, not string arrays.** Filtering by genre and network is a headline feature, so they must be consistent, queryable entities — free-text arrays risk inconsistent values ("Sci-Fi" vs "Science Fiction") and would make the network filter unreliable.

---

## 5. API endpoints (REST)

### series — public

| Method | Path               | Purpose                                  | Auth   |
| ------ | ------------------ | ---------------------------------------- | ------ |
| GET    | `/series`          | List + search + filter + sort + paginate | Public |
| GET    | `/series/random`   | One random series (optionally filtered)  | Public |
| GET    | `/series/genres`   | Genre list for the filter UI             | Public |
| GET    | `/series/networks` | Network list for the filter UI           | Public |
| GET    | `/series/:id`      | Series detail (with seasons)             | Public |

`GET /series` query params: `q` (text search), `genre` (slug, repeatable), `network` (slug, repeatable), `type` (`SERIES` | `MINISERIES`), `year` (first-air year), `minRating` (0–10), `sort` (`popular` | `rating` | `newest` | `oldest`), `page` (default 1), `limit` (default 20, max 50).

### auth — public

| Method | Path             | Purpose                                | Auth                   |
| ------ | ---------------- | -------------------------------------- | ---------------------- |
| POST   | `/auth/register` | Register (email + password + name)     | Public                 |
| POST   | `/auth/login`    | Login, returns access + refresh tokens | Public                 |
| POST   | `/auth/refresh`  | New access token from refresh token    | Public (refresh token) |
| POST   | `/auth/logout`   | Invalidate refresh token               | Auth                   |

### users — auth

| Method | Path        | Purpose         | Auth |
| ------ | ----------- | --------------- | ---- |
| GET    | `/users/me` | Own profile     | Auth |
| PATCH  | `/users/me` | Update own name | Auth |

### watchlist — auth

| Method | Path                   | Purpose                       | Auth |
| ------ | ---------------------- | ----------------------------- | ---- |
| GET    | `/watchlist`           | Own watchlist (paginated)     | Auth |
| POST   | `/watchlist`           | Add a series (`{ seriesId }`) | Auth |
| DELETE | `/watchlist/:seriesId` | Remove a series               | Auth |

### comments — mixed

| Method | Path                   | Purpose                                         | Auth              |
| ------ | ---------------------- | ----------------------------------------------- | ----------------- |
| GET    | `/series/:id/comments` | Comments for a series (paginated, newest first) | Public            |
| POST   | `/series/:id/comments` | Add a comment (`{ body }`)                      | Auth              |
| DELETE | `/comments/:id`        | Delete own comment                              | Auth (owner only) |

### import — script, not an HTTP endpoint

The importer is a NestJS standalone script (`npm run import`), run from the CLI (and later on a schedule). It is not exposed as an HTTP endpoint. Its mismatch review list is a file/log the user reviews (see §6).

---

## 6. Data import

- **Primary source: TMDB API** (free key, signup only, no card). `GET /discover/tv` with `with_status=3` (Ended) and `language=en-US` for English titles/overviews.
- **Cross-check: TVmaze API** (free, no key). Compare the key fields: status, season count, episode count, first air year.
- **Optional third source: OMDb API** (free key, 1,000 calls/day) — only if TMDB and TVmaze disagree and a tiebreaker is needed.
- **Rule: auto-import only when TMDB and TVmaze agree on the key fields.** Mismatches go to a review list (a simple file/log), never auto-imported. The user resolves them.
- **Scope:** start with ~100–200 popular ended series, not the whole catalog.
- **Posters:** store TMDB image paths (`posterPath`, `backdropPath`); do not download images.
- **Attribution:** TMDB attribution ("This product uses the TMDB API but is not endorsed or certified by TMDB" + logo) is required on the site — a condition of the free API.

---

## 7. Auth rules

- **Public, no account:** browsing, search, filters, series detail, random button, reading comments, seeing the rating.
- **Account ONLY for:** comments and watchlist (bookmark).
- **Displayed rating:** TMDB's community score (`voteAverage` / `voteCount`). No account, no spam.
- **User star-ratings: deferred.** A trustworthy per-user rating needs accounts + anti-spam; it is not in MVP.

---

## 8. Monitoring, logging, security (solid, not enterprise)

**Logging (professional, structured):**

- NestJS Logger, structured JSON logs.
- Every request logged: method, path, status, duration.
- Errors logged with full context (no passwords, no tokens, no secrets in logs).

**Monitoring:**

- Health endpoints: `GET /health`, `GET /health/db` (real DB query, same as the blog).
- Free uptime monitor (UptimeRobot or Better Stack) pinging `/health` every few minutes.
- Sentry free tier for error tracking.

**Security:**

- Helmet (security headers).
- CORS allowlist — own frontend domain only.
- Rate limiting — general limit + stricter on auth endpoints.
- `class-validator` DTOs on all inputs.
- JWT access token (short-lived) + refresh token; passwords hashed (argon2/bcrypt).
- Prisma (parameterized queries — no SQL injection by construction).
- Secrets only in env vars, never in code or git.

---

## 9. UI — 3 main screens only

1. **Home** — search bar + popular series + genre browsing.
2. **Series detail** — poster, synopsis, seasons/episodes, rating, comments, "add to watchlist", "random" button.
3. **Watchlist** — own saved series (login required).

- English, left-to-right (LTR), dark theme, poster grid (like Netflix/IMDb).
- One job per screen, uncluttered — no crowded pages.

---

## 10. Project structure

**Backend (NestJS) — one module per feature:**

- `series`, `auth`, `users`, `watchlist`, `comments`, `import`
- Thin controllers (routing + validation only); logic in services.
- DTOs + `class-validator` on every input; guards for auth.
- `src/common/` for shared pieces (logging, health, error filter).

**Frontend (Next.js):**

- `app/` routes: `/` (home), `/series/[slug]` (detail — slug + TMDB id, e.g. `/series/breaking-bad-1396`), `/watchlist`, `/auth/*`.
- `components/` (poster card, filters, pagination), `lib/` (API client).

**Quality rules:**

- Strict TypeScript (`strict: true`, no `any`).
- ESLint + Prettier (enforced by pre-commit hook).
- Small commits with clear messages; README for the repo.

---

## 11. Build order (milestones)

1. **Design** — this document (approve first).
2. **Skeleton + auth** — NestJS project, modules, Prisma schema, register/login.
3. **Importer + seed data** — TMDB import script, cross-check, first ~100–200 series in the DB.
4. **Series API** — list/search/filter/sort/paginate, detail, random, genre/network lists.
5. **Watchlist + comments API** — account-only features.
6. **Frontend** — 3 screens (home, detail, watchlist).
7. **Deploy** — Vercel (frontend) + VPS (backend) + Neon (DB), monitoring on.

---

## 12. How it gets built

- **Ticket-based:** the design is broken into small vertical-slice tickets, one at a time, each with acceptance criteria (Matt Pocock `to-tickets` style). No big-bang tasks.
- **Only these Matt Pocock skills apply:** `grill-me` (design interviews), `to-tickets` (ticket breakdown), `tdd` (test-first for core services), `code-review` (review after each piece), `setup-pre-commit` (Prettier + typecheck + tests on commit). The other 30+ skills are not used — guard against over-engineering.
- **opencode:** used for building (subscription ends ~2026-12-08, ~70% quota left as of 2026-11-25). It builds one ticket at a time from the approved design; each piece is reviewed before moving on.

---

## 13. Decisions (resolved 2026-11-25)

1. **Hosting payment:** the user pays by card at deploy time (week 5). No blocker.
2. **Admin role:** the user is the admin — he resolves import mismatches himself and deletes abusive comments.
3. **Comments publishing:** publish immediately in MVP. Post-MVP: automated moderation (rate limiting, report button, auto-hide after N reports, keyword/profanity filter) so he never has to check comments one by one — manual per-comment review is explicitly out.
4. **Series URLs (decided):** `/series/<slug>-<tmdbId>`, e.g. `/series/breaking-bad-1396`. The slug comes from the English original title (latin characters, SEO-friendly); the TMDB id at the end is what routing looks up. A stale slug 301-redirects to the canonical URL.

## 14. SEO (added 2026-11-25)

- Series pages are server-rendered (Next.js SSR/SSG) so search engines see the full content.
- Every series page has unique meta: title, description, Open Graph + Twitter cards (with the poster image).
- JSON-LD structured data on series pages (`TVSeries`: name, genre, numberOfSeasons, aggregateRating).
- `sitemap.xml` with all series pages (regenerated on import) + `robots.txt`.
- Canonical URL is the slug + id URL; stale slugs 301-redirect to it.
- English titles and descriptions throughout the content and meta; the URL slug stays Latin (from the original title).
- Performance counts for SEO: posters via TMDB CDN at the right size, lazy loading, fast pages.
- Implemented with the frontend milestone; verified at deploy.

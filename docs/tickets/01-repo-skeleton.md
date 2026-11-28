# 01: Repo + project skeleton

**What to build:** A working NestJS backend and a Next.js frontend that both
boot, a Prisma schema matching the design, ESLint + Prettier enforced by a
pre-commit hook, and a README. End to end: clone the repo, install, run — the
backend answers `GET /health` with 200 and the frontend renders a placeholder
home page. (The GitHub repo already exists — created empty by the user. Do NOT
create a new repo; work in the existing one, default branch `main`.)

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

**Files (intended locations, per design §10):**
- Repo root: `README.md`, `.gitignore` (`.env*` ignored), `.env.example`
  files (variable names only, no values)
- `backend/` — NestJS app: `src/main.ts`, `src/health/` (minimal `/health`
  endpoint), `prisma/schema.prisma`
- `frontend/` — Next.js app: `src/app/page.tsx` (placeholder home page)
- `.husky/` — pre-commit hook (Prettier + typecheck)
- `backend/package.json`, `frontend/package.json` (separate apps, same layout
  as the blog repo)

**Source:** design §2, §4, §10, §12 (`setup-pre-commit` skill).

- [ ] Repo on GitHub (public, already created by the user), default branch
  `main`, with `backend/` and `frontend/` checked in
- [ ] `cd backend && npm install && npm run start:dev` boots NestJS and
  `GET /health` returns 200 JSON
- [ ] `cd frontend && npm install && npm run dev` renders the home page
  (placeholder is fine at this stage)
- [ ] Prisma schema has all models from design §4: Series, Season, Genre,
  Network, User, WatchlistItem, Comment — plus `User.role` (see note below)
- [ ] `npx prisma migrate dev` creates the tables against the local PostgreSQL database and
  `npx prisma generate` works
- [ ] ESLint + Prettier configured in both apps; `npm run lint` and
  `npm run format:check` pass
- [ ] Pre-commit hook (Husky, `setup-pre-commit` skill): Prettier + typecheck
  run on commit; a commit with a formatting error is blocked
- [ ] README.md explains the project, how to run backend and frontend, and
  the required env vars (names only, no values)
- [ ] No secrets in git: `.env*` ignored; `.env.example` files list the
  variable names
- [ ] Strict TypeScript on in both apps (`strict: true`); `npm run build`
  passes in both

**Do NOT:**
- No features yet (no auth, no series endpoints, no importer).
- No seed data in the database.
- No deploy, no monitoring setup beyond the minimal `/health` endpoint.
- No extra skills or tooling beyond the agreed five (grill-me, to-tickets,
  tdd, code-review, setup-pre-commit).

**Note:** `User.role` (`USER` | `ADMIN`, default `USER`) is not in design §4,
but it is required by decision §13.2 — the user is the admin who deletes
abusive comments. There is no admin UI in MVP; the admin user is created by
updating the `role` in the database directly.

# Finished Series

A public reference site for TV series that have actually finished. The core
promise is simple: **only finished series** — no waiting for a next season, no
cancelled-on-a-cliffhanger shows.

This repository contains a NestJS backend, a Next.js frontend, the Prisma data
model, and the shared tooling needed to build the features on top of them.

## What is implemented

- NestJS backend with `GET /health`
- Email + password auth with httpOnly cookies
- `GET /users/me` and `PATCH /users/me`
- TMDB importer CLI for ended series with TVmaze cross-check
- Next.js frontend with a placeholder home page and auth pages
- Prisma schema for series, seasons, genres, networks, users, refresh tokens,
  watchlists, and comments
- ESLint + Prettier in both apps
- Husky pre-commit hook (Prettier check + typecheck)
- Local PostgreSQL only

Series endpoints, seed data, and deployment are **not** part of this stage.

## Prerequisites

- Node.js 20.19 or newer
- npm
- A local PostgreSQL server

## Install

Install the root tooling first (Husky is configured by the root `prepare`
script):

```bash
npm install
```

Then install each app:

```bash
cd backend
npm install

cd ../frontend
npm install
```

## Environment variables

Create `backend/.env` and `frontend/.env.local` locally. These files are ignored
by Git. Only the variable names are listed here — never commit values.

### Backend (`backend/.env`)

| Variable               | Purpose                                        |
| ---------------------- | ---------------------------------------------- |
| `DATABASE_URL`         | PostgreSQL connection string (local database)  |
| `PORT`                 | HTTP port for the NestJS API                   |
| `ACCESS_TOKEN_SECRET`  | Secret used to sign access tokens              |
| `ACCESS_TOKEN_TTL`     | Access token lifetime in seconds               |
| `REFRESH_TOKEN_TTL`    | Refresh token lifetime in seconds              |
| `CORS_ORIGINS`         | Comma-separated allowed frontend origins       |
| `TMDB_API_KEY`         | TMDB API key used by the importer              |
| `TMDB_IMPORT_LIMIT`    | Maximum series to import (default 200)         |
| `OMDB_API_KEY`         | Optional OMDb key for mismatch tiebreakers     |
| `SENTRY_DSN`           | Optional Sentry DSN; Sentry stays off if unset |
| `GOOGLE_CLIENT_ID`     | Google OAuth client ID                         |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret                     |
| `GOOGLE_REDIRECT_URI`  | Frontend Google callback URL                   |
| `GITHUB_CLIENT_ID`     | GitHub OAuth App client ID                     |
| `GITHUB_CLIENT_SECRET` | GitHub OAuth App client secret                 |
| `GITHUB_REDIRECT_URI`  | Frontend GitHub callback URL                   |

### Frontend (`frontend/.env.local`)

| Variable              | Purpose                     |
| --------------------- | --------------------------- |
| `NEXT_PUBLIC_API_URL` | Base URL of the backend API |

Use `.env.example` in each app as the list of required names. It contains no
values.

## Database

Use a **local PostgreSQL** database only. Create a database for the project (for
example, `finished_series`) and point `DATABASE_URL` at it.

Then create the tables and generate the Prisma client:

```bash
cd backend
npx prisma migrate dev
npx prisma generate
```

No seed data is included in this ticket.

## Import series

The TMDB importer is a CLI script, not an HTTP endpoint. It imports ended
series in English (`en-US`) and stores TMDB image paths only — no images are
downloaded.

```bash
cd backend
npm run import
```

The default limit is 200 series; `TMDB_IMPORT_LIMIT` can lower it. Re-running
the import updates existing series by TMDB id instead of duplicating them.

Each candidate is cross-checked against TVmaze on status, season count, episode
count, and first air year. Only agreeing series are stored. Disagreements and
missing TVmaze records are skipped and appended to
`backend/data/import-review.md` for manual review. That file is generated and
ignored by Git.

When TMDB and TVmaze disagree and `OMDB_API_KEY` is set, OMDb is queried once
for that series and its values are added to the review entry. OMDb never changes
the import decision, and it is never called for agreeing series.

Use the importer against the local development database only. Do not run a
production import yet.

## Run the backend

```bash
cd backend
npm run start:dev
```

The API listens on `http://localhost:3000` by default. Check it with:

```bash
curl http://localhost:3000/health
```

Expected response: `200` with `{"status":"ok"}`.

## Monitoring & logging

### Request logs

The backend writes **one JSON line per request to stdout** — no files, no log
shipping. The deployment platform captures stdout.

Each line contains `level`, `requestId`, `method`, `path`, `status`, and
`durationMs`. Failed requests also include the error `message` and `stack`.
Request bodies and headers are never logged, so passwords and tokens do not
appear in logs.

To watch logs locally, run the backend in the foreground (`npm run start:dev`)
and read the JSON lines in the terminal. In production, use the platform's log
viewer.

### Health checks

| Endpoint         | What it checks                     | Response                                          |
| ---------------- | ---------------------------------- | ------------------------------------------------- |
| `GET /health`    | Process is up                      | `200 {"status":"ok"}`                             |
| `GET /health/db` | Real `SELECT 1` against PostgreSQL | `200 {"status":"ok"}` or `503 {"status":"error"}` |

`/health/db` fails (`503`) if the database is unreachable or a query takes
longer than 3 seconds.

### Sentry (error tracking)

Sentry is **env-gated**: with no `SENTRY_DSN`, nothing is initialised and no
events leave the machine. To enable it:

1. Create a free Sentry account and a Node.js project.
2. Copy the project's DSN into `backend/.env`:

   ```text
   SENTRY_DSN=https://<key>@<org>.ingest.sentry.io/<project>
   ```

3. Set `NODE_ENV` (for example `production`) so events are tagged with the
   right environment, then restart the backend.
4. Trigger a server error (a thrown 500) and confirm the event appears in the
   Sentry dashboard. Release is reported as `finished-series-backend@<version>`.

### Uptime monitor (deploy time)

Once the public URL exists (ticket 15):

1. Create a free UptimeRobot or Better Stack account.
2. Add an HTTP monitor for `https://<deployed-host>/health`, checked every
   5 minutes.
3. Point alerts at your email (or the free tier's notification channel).

### Existing security baseline

These are already active and need no extra setup:

- Helmet security headers
- CORS allowlist from `CORS_ORIGINS` (comma-separated origins)
- Global rate limit of 100 requests/minute per client
- Stricter auth limit of 10 requests/minute
- Comment rate limit of 5 comments/minute per user

## OAuth login (Google + GitHub)

The login and register pages also offer **Continue with Google** and
**Continue with GitHub**. OAuth sign-in creates the same session as email
login (httpOnly JWT cookies + DB-backed rotating refresh tokens).

OAuth is configured per environment. Until the values below exist,
`POST /auth/google` and `POST /auth/github` return `503`.

### User setup steps

1. **Google:** in Google Cloud Console, create an OAuth client ID (type
   "Web application") and add the authorized redirect URI
   `http://localhost:3001/auth/google/callback`.
2. **GitHub:** in GitHub Developer Settings, create an OAuth App with the
   callback URL `http://localhost:3001/auth/github/callback`.
3. Copy the credentials into `backend/.env`:

   ```text
   GOOGLE_CLIENT_ID=...
   GOOGLE_CLIENT_SECRET=...
   GOOGLE_REDIRECT_URI=http://localhost:3001/auth/google/callback
   GITHUB_CLIENT_ID=...
   GITHUB_CLIENT_SECRET=...
   GITHUB_REDIRECT_URI=http://localhost:3001/auth/github/callback
   ```

4. Restart the backend and try both buttons from `/auth/login`.

Production redirect URIs are set at deploy time (ticket 15); update both the
provider apps and `backend/.env` when the public domain exists.

Accounts are linked by verified email: signing in with Google/GitHub using an
email that already has an account links to that account instead of creating a
duplicate. OAuth-only accounts have no password, so email login for them
returns the normal invalid-credentials error.

## Admin comments dashboard

The comment moderation dashboard lives under a secret path segment that is
never committed and never linked anywhere on the site. Set the same value in
`backend/.env` and `frontend/.env.local`:

```text
ADMIN_PATH_SECRET=<a long random string>
```

The login page is `/<ADMIN_PATH_SECRET>` and the dashboard is
`/<ADMIN_PATH_SECRET>/comments` (bookmark them). Visiting `/admin` or any other
wrong segment returns a plain 404. The secret is obscurity only — every admin
API route also requires a user with the `ADMIN` role.

### Create the admin user

```bash
cd backend
npm run create-admin
```

Prompts for an email and a hidden password. It creates a new `ADMIN` user or
promotes an existing user with that email (and resets its password). Passwords
are hashed with the same argon2 setup as registration.

### Optional: Cloudflare Turnstile

Set `TURNSTILE_SECRET_KEY` in `backend/.env` and
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` in `frontend/.env.local` to enforce the
CAPTCHA on the admin login and the comment form. With no keys the CAPTCHA is
bypassed, which is the local-development default.

### Anti-spam (server-side)

- Comment posting: 5 per 10 minutes per user, plus a per-IP limit.
- Hidden honeypot field; filled values are rejected.
- Link/URL, shortener, keyword, and repetition blocklist (extend with
  `COMMENT_BLOCKLIST` in `backend/.env`, comma-separated).
- Reports: 3 reports auto-hide a comment until an admin reviews it.

## Run the frontend

```bash
cd frontend
npm run dev
```

Open `http://localhost:3001`. The frontend calls the backend at
`NEXT_PUBLIC_API_URL` (default `http://localhost:3000`).

## Quality checks

Root:

```bash
npm run check
```

Backend and frontend, from each app directory:

```bash
npm run lint
npm run format:check
npm run typecheck
npm run build
```

Backend unit tests:

```bash
cd backend
npm test
```

The pre-commit hook runs Prettier checks on staged files and TypeScript
typechecking in both apps. A formatting or type error blocks the commit.

## Project structure

```text
backend/    NestJS API and Prisma schema
frontend/   Next.js app (App Router)
docs/       Design document and tickets
.husky/     Git hooks
```

Backend rules for future features: one NestJS module per feature, thin
controllers, logic in services, and DTOs with `class-validator` on every input.

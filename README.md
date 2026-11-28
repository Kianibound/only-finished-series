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

| Variable              | Purpose                                       |
| --------------------- | --------------------------------------------- |
| `DATABASE_URL`        | PostgreSQL connection string (local database) |
| `PORT`                | HTTP port for the NestJS API                  |
| `ACCESS_TOKEN_SECRET` | Secret used to sign access tokens             |
| `ACCESS_TOKEN_TTL`    | Access token lifetime in seconds              |
| `REFRESH_TOKEN_TTL`   | Refresh token lifetime in seconds             |
| `CORS_ORIGINS`        | Comma-separated allowed frontend origins      |
| `TMDB_API_KEY`        | TMDB API key used by the importer             |
| `TMDB_IMPORT_LIMIT`   | Maximum series to import (default 200)        |
| `OMDB_API_KEY`        | Optional OMDb key for mismatch tiebreakers    |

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

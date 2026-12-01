# Security hardening — OWASP Top 10 (2021)

Audit of the Finished Series app: NestJS API, PostgreSQL via Prisma, and the Next.js frontend. This was a manual code review plus live checks against the running API — no penetration test, WAF, or 2FA (all out of scope).

Status legend: **ok** (no issue found), **fixed** (gap closed in this pass), **accepted risk** (documented, deliberately not changed).

| #   | Category                    | Status                |
| --- | --------------------------- | --------------------- |
| A01 | Broken access control       | ok                    |
| A02 | Cryptographic failures      | ok                    |
| A03 | Injection                   | ok                    |
| A04 | Insecure design             | ok                    |
| A05 | Security misconfiguration   | fixed                 |
| A06 | Vulnerable components       | fixed + accepted risk |
| A07 | Authentication failures     | ok                    |
| A08 | Software and data integrity | ok                    |
| A09 | Logging and monitoring      | ok                    |
| A10 | Server-side request forgery | ok                    |
| —   | Frontend                    | ok                    |

## What was checked, by category

### A01 — Broken access control: ok

Every route that mutates or reads private data is scoped to the signed-in user or an admin.

- Comment edit is owner-only and returns `403` for everyone else, including admins (`backend/src/comments/comments.service.ts:227`).
- Comment delete allows the owner or an admin, re-checked against the database role at delete time (`comments.service.ts:470-474`).
- Reports and votes are attributed to the current user; a user cannot act as someone else.
- Watchlist add/list/delete and `/users/me` use the user id from the access token, never a client-supplied id.
- All `/admin/*` routes use `AdminGuard`, which verifies the `ADMIN` role from the database on every request.
- There are no HTTP endpoints that run imports; imports are CLI scripts only.
- Live check: a normal user calling the admin comment API gets `403`; editing or deleting someone else's comment gets `403`.

### A02 — Cryptographic failures: ok

- Passwords are hashed with argon2 (memory-hard, a strong choice — this app uses argon2 instead of bcrypt).
- Refresh tokens are random 48-byte values stored only as SHA-256 hashes; the raw token exists only in the httpOnly cookie.
- Access tokens are signed JWTs; the signing secret comes from the environment and the app refuses to start without it.
- Cookies are `httpOnly`, `sameSite=lax`, and `secure` in production (`backend/src/auth/auth.cookies.ts`).
- API responses expose only `id`, `email`, and `name` — no password hashes, roles, or tokens.
- `.env.example` contains empty placeholders only; real values stay in gitignored `.env` files.

### A03 — Injection: ok

- All database access goes through Prisma's query builder.
- The only raw SQL is the health check's constant `SELECT 1` (`backend/src/health/health.service.ts:19`); it takes no user input.
- The global validation pipe whitelists DTO fields and rejects unknown properties, so controllers only receive validated input.
- TMDB/TVmaze text is stored as data and rendered as text by React, which escapes it.

### A04 — Insecure design: ok

Rate limits are in place and sensible:

- 100 requests/minute globally.
- 10 requests/minute on auth routes (register, login, OAuth).
- 5 attempts per 15 minutes on admin login.
- 5 comments per 10 minutes per user, plus 10 per 10 minutes per IP.
- Comment spam also has a honeypot field, a keyword/URL blocklist, and auto-hide after 3 reports.
- Live check: the 6th comment inside the window returns `429`; the 6th admin login attempt returns `429`.

### A05 — Security misconfiguration: fixed

- Helmet security headers are enabled, and live responses include them.
- Error responses never include stack traces: there is no custom exception filter, so Nest's default handler returns only a status, message, and error type.
- The `.env.example` template has no real secrets.
- **Issue found:** when `CORS_ORIGINS` was unset, the CORS middleware fell back to the `cors` package default (allow any origin). **Fixed** in `backend/src/main.ts`: an empty setting now falls back to `http://localhost:3001` in development and stops the app at startup in production, so the permissive default can never be reached. `.env.example` now states that `CORS_ORIGINS` is required in production.
- Live check: allowed origin receives `Access-Control-Allow-Origin`; an unknown origin does not.

### A06 — Vulnerable components: fixed + accepted risk

- `npm audit` initially reported one critical (`cross-spawn` command injection, reached through `argon2 → cross-env`) and a high (`effect` ReDoS through the Prisma tooling).
- **Fixed:** `npm audit fix` in `backend/` bumped `cross-spawn` to a patched version (compatible update; tests and build re-run afterwards). `frontend/` reports zero vulnerabilities.
- **Accepted risk:** the `effect` ReDoS is only in Prisma's development CLI (`prisma@7.10.1 → @prisma/config → effect`) and is not part of the running API. The suggested fix downgrades Prisma to v6, which is a breaking change for the tooling. Left as-is and documented.

### A07 — Authentication failures: ok

- Registration requires an 8–128 character password.
- Login and admin login return the same generic "Invalid email or password" for unknown email, wrong password, or non-admin account.
- Admin login also requires the `ADMIN` role plus an optional `ADMIN_EMAILS` allowlist.
- Refresh tokens rotate on every refresh (old token revoked) and are revoked on logout; cookies are cleared too.
- OAuth uses a random, database-stored, 10-minute, single-use `state`; the post-login redirect only accepts same-site paths (no open redirect).

### A08 — Software and data integrity: ok

- Import data comes only from fixed TMDB/TVmaze/OMDb endpoints and is verified before it is stored.
- Lockfiles are committed, so installs are reproducible.
- Refresh tokens cannot be forged (random, hashed at rest) and are never deserialized from client-controlled data.

### A09 — Logging and monitoring: ok

- A request-log interceptor records method, path, status, duration, and a request id; error entries add the message and stack **server-side only**.
- Authentication failures and admin actions (hide/unhide/delete) appear in those logs; passwords, tokens, and request bodies are never logged.
- `/health` exists and Sentry is enabled only when `SENTRY_DSN` is set.
- **Accepted risk:** `request.ip` is used for per-IP comment limits, but the app does not set `trust proxy`. Behind a reverse proxy every request would appear to come from the proxy's IP, weakening the per-IP limit. Accepted for a single-host deployment; set `trust proxy` when a load balancer is introduced.

### A10 — Server-side request forgery: ok

- All outbound requests use hard-coded hosts: TMDB, TVmaze, OMDb, Cloudflare Turnstile, GitHub OAuth, and Google OAuth.
- No endpoint accepts a URL and fetches it; the Next.js slug redirect only fetches the internal API with a parsed numeric id.
- The comment blocklist rejects URL-looking text as defense in depth.

### Frontend: ok

- Only public values use the `NEXT_PUBLIC_` prefix (API URL, site URL, Turnstile site key). The admin path secret and all real secrets are read server-side only.
- Auth relies on httpOnly cookies; no tokens or sensitive data are kept in `localStorage`. `sessionStorage` holds only a validated same-site redirect path during OAuth.

## Checks run

- Backend lint, typecheck, build, and unit tests.
- Frontend lint, typecheck, and production build.
- `npm audit` on both packages (0 critical; one high documented above).
- Live API: admin access returns `403` for normal users, owner-only comment actions return `403`, comment and admin-login limits return `429`, security headers and the CORS allowlist behave as expected, and error bodies contain no stack traces.

# 02: Auth (register / login / refresh / logout)

**What to build:** A visitor can register with email + password + name, log
in, stay logged in via httpOnly cookies, and see their own profile; logout
clears the session. End to end: register → login → `GET /users/me` returns
the profile → logout → `/users/me` returns 401.

**Blocked by:** 01: Repo + project skeleton.

**Status:** ready-for-agent

**Files (intended locations, per design §5, §7, §10):**
- `backend/src/auth/` — module, controller, service, JWT guard/strategy
- `backend/src/users/` — module, controller, service (`GET /users/me`,
  `PATCH /users/me`)
- DTOs with `class-validator` on every auth input
- `frontend/src/app/auth/login/page.tsx`,
  `frontend/src/app/auth/register/page.tsx`
- `frontend/src/lib/api-client.ts` — cookie-based fetch (no tokens in
  localStorage)

**Source:** design §5 (auth, users), §7, §8 (security).

- [ ] `POST /auth/register` creates a user with a hashed password (argon2 or
  bcrypt), validates email format and password length (min 8), and rejects a
  duplicate email with 409
- [ ] `POST /auth/login` returns 200 and sets access + refresh tokens as
  httpOnly cookies; a wrong password returns 401
- [ ] `POST /auth/refresh` issues a new access token from the refresh cookie;
  an invalid or expired refresh token returns 401
- [ ] `POST /auth/logout` clears both cookies
- [ ] `GET /users/me` returns the logged-in user's id, email and name;
  without a cookie it returns 401
- [ ] `PATCH /users/me` updates only the caller's own name; a user can never
  change another user's data
- [ ] Auth endpoints have stricter rate limiting than the general limit
- [ ] Frontend: `/auth/register` and `/auth/login` pages (Persian, RTL, dark)
  that work end to end; errors are shown in Persian
- [ ] A few unit tests for the auth service (password hashing, token
  issue/verify)

**Do NOT:**
- No OAuth (email + password only in MVP).
- No user star-ratings.
- No admin UI, no password-reset flow.
- No storing tokens in localStorage — httpOnly cookies only.

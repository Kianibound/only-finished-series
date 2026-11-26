# 14: Monitoring, logging, health, Sentry, security baseline

**What to build:** Professional observability for the backend: structured
JSON logs for every request, health endpoints, Sentry error tracking, and
the security baseline (Helmet, CORS allowlist, rate limiting). End to end:
hit any endpoint → one JSON log line appears; break the DB → `/health/db`
fails; throw an error → it shows up in Sentry.

**Blocked by:** 01: Repo + project skeleton.

**Status:** ready-for-agent

**Files (intended locations, per design §8, §10):**
- `backend/src/common/` — logging interceptor/middleware, health module
  (`GET /health`, `GET /health/db`)
- `backend/src/main.ts` — Helmet, CORS, global rate limiting
- Sentry setup (env-gated; off in local dev by default)
- README documents where logs go and how to check `/health`

**Source:** design §8.

- [ ] Every request is logged as one structured JSON line: method, path,
  status, duration (ms)
- [ ] Errors are logged with full context (stack, request id) and never
  include passwords, tokens or secrets
- [ ] `GET /health` returns 200; `GET /health/db` runs a real `SELECT 1` and
  returns `{"status":"ok"}`
- [ ] Sentry (free tier) is wired in and captures unhandled errors with the
  release/environment set; a test error reaches the Sentry dashboard
- [ ] Helmet headers are on; CORS allows only the frontend origin (env var,
  e.g. `FRONTEND_URL`); other origins get a CORS error
- [ ] A general rate limit applies to all endpoints; auth endpoints already
  have the stricter limit (02)
- [ ] README documents where logs go and how to check `/health`

**Do NOT:**
- No enterprise monitoring (no APM, no custom dashboards).
- No logging of request bodies that may contain passwords.
- No Sentry in local dev by default (env-gated).

**Note:** the uptime monitor (UptimeRobot or Better Stack pinging `/health`)
is configured in ticket 15, once the public URL exists.

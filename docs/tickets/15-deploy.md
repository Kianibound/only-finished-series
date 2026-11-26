# 15: Deploy (Vercel + Hetzner VPS + Neon)

**What to build:** The site is live: frontend on Vercel, backend on a
Hetzner VPS in Docker behind Caddy, database on Neon, uptime monitor pinging
`/health`. End to end: open the public URL → home loads → search works →
log in → watchlist works.

**Blocked by:** 09: Frontend home page; 10: Frontend series detail page;
11: Frontend watchlist page; 12: Random-series button; 13: SEO;
14: Monitoring, logging, health, Sentry, security baseline.

**Status:** ready-for-agent

**Files (intended locations, per design §2, §8, §11):**
- `backend/Dockerfile`, `backend/docker-compose.yml` (or compose file),
  `Caddyfile`
- Vercel project settings (root directory `frontend`)
- `docs/deploy.md` — runbook: servers, deploy commands, how to redeploy
  after a push

**Source:** design §2 (hosting), §8 (monitoring), §11 step 7, §13.1 (user
pays by card at deploy time).

- [ ] Frontend deploys from the repo on Vercel (free tier); the production
  URL serves the home page
- [ ] Backend runs on the Hetzner VPS (~€4/mo) in Docker behind Caddy with
  automatic HTTPS
- [ ] Backend env (`DATABASE_URL`, JWT secrets, `TMDB_API_KEY`,
  `FRONTEND_URL`) lives in an env file on the server, never in git
- [ ] The database is Neon (PostgreSQL); migrations run on deploy
  (`prisma migrate deploy`)
- [ ] CORS on the backend allows only the Vercel frontend URL; login works
  end to end in production
- [ ] Uptime monitor (UptimeRobot or Better Stack, free) pings `GET /health`
  every few minutes and alerts the user
- [ ] Sentry receives production errors (verify with a test error or the
  first real one)
- [ ] The sitemap is regenerated on deploy (`npm run sitemap`, see 13)
- [ ] A smoke test passes in production: home loads, search returns results,
  a series page renders, login + watchlist + comment work
- [ ] `docs/deploy.md` records the servers, the deploy commands, and how to
  redeploy after a push

**Do NOT:**
- No deploy from a laptop-only setup (the VPS is the server).
- No secrets in the repo or in the `Caddyfile`.
- No skipping the smoke test.

**Note — open question (see 00-README note 1):** Caddy automatic HTTPS needs
a domain name pointing at the VPS, and the design doc names none. This ticket
is blocked on having a domain (or free subdomain) for the backend. Without
one, the HTTPS frontend cannot call a plain-HTTP backend.

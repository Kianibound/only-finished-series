# 08: Comments API

**What to build:** Anyone can read a series' comments; a logged-in user can
post one and delete their own. Comments publish immediately. End to end:
post a comment → it appears at the top of the list → delete it → it is gone.

**Blocked by:** 02: Auth; 03: TMDB importer script.

**Status:** ready-for-agent

**Files (intended locations, per design §5, §10):**
- `backend/src/comments/` — module, controller, service, DTOs

**Source:** design §5 (comments), §7, §13.2/§13.3 (admin deletes abusive
comments; publish immediately).

- [ ] `GET /series/:id/comments` returns comments newest first, paginated
  (`page`/`limit`, same convention as `/series`); public, no login needed
- [ ] `POST /series/:id/comments` with `{ body }` creates a comment for the
  logged-in user; an empty body returns 400; posting without login returns
  401; posting on an unknown series returns 404
- [ ] `DELETE /comments/:id` deletes the caller's own comment; deleting
  someone else's returns 403 — except an `ADMIN`, who may delete any comment
  (see 01, `User.role`)
- [ ] Comments publish immediately (no approval queue)
- [ ] Basic rate limiting on posting (a few comments per minute per user) so
  one account cannot flood a series
- [ ] A unit test proves cross-user delete is forbidden and admin delete is
  allowed

**Do NOT:**
- No moderation UI, no keyword filter in MVP.
- No manual per-comment review.
- No editing comments, no replies/threading.

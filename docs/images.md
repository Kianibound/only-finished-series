# Image delivery

## The problem

Every poster, backdrop, and cast photo originally loaded straight from
`image.tmdb.org` in the browser, often at a larger size than displayed
(e.g. w500 posters in 216px cards, w1280 backdrops for blurred section
washes, and every hero backdrop mounted — and therefore downloaded —
at once). The TMDB CDN is slow and flaky from some networks (notably
Tehran), so hero/transition/detail images could take seconds or fail
outright, especially on slow connections.

## The architecture

Browsers now only talk to our own API for imagery, including YouTube
trailer thumbnails (`GET /images/youtube/:videoId/:quality`, with
11-character video-id and quality allowlists):

```
Browser ──► GET /images/:preset/:fileName ──► Nest ImagesModule
                                                │  disk cache hit ──► serve
                                                │  miss ──► fetch image.tmdb.org once
                                                │         sharp resize + WebP/AVIF
                                                └──────── store on disk, serve
```

- **Presets, not arbitrary sizes** (`thumb` 92, `cast` 185,
  `poster-card` 342, `poster-lg` 500, `wash` 780, `backdrop` 1280):
  each image is exactly the size it is displayed at, and the set of
  cacheable variants stays small.
- **Format negotiation**: AVIF when the browser advertises it, WebP
  otherwise (quality 55/72). Typical backdrop drops from ~300–600 KB
  JPEG to ~60–120 KB; a card poster to ~15–30 KB.
- **Disk cache** (`IMAGE_CACHE_DIR`, default `backend/.cache/images`,
  gitignored): upstream is fetched once per variant, ever. Concurrent
  first-requests for the same image are coalesced into one fetch.
  Writes are rename-atomic.
- **Immutable HTTP caching**: `Cache-Control: public,
  max-age=31536000, immutable` + `ETag`/`304`. TMDB paths never change
  content (a new image is a new path), so browsers and any future CDN
  can cache forever.
- **Security**: preset allowlist + flat file-name validation; upstream
  host/directory are hard-coded, so no SSRF or path traversal. The
  route skips the API rate limiter (one page view legitimately loads
  dozens of images); abuse is bounded by the allowlists and the cache.
- **Burst control**: upstream fetches are capped at 6 concurrent
  (FIFO queue) over a keep-alive agent, and sharp is limited to 2
  threads. A home-page burst of uncached images therefore cannot make
  every image compete for the same slow connection or starve the API.
- **Failure behavior**: 5s upstream timeout and a 5s foreground
  deadline. On timeout/failure the request immediately receives a
  generated branded placeholder at the correct aspect
  (`max-age=0, must-revalidate` + `X-Image-Placeholder: 1`, so browsers
  revalidate and intent preloads retry instead of caching the placeholder),
  while exactly one background retry populates the real image for the
  next view — never a broken image and never a long hang. Cached
  images keep serving during a TMDB/YouTube outage.
- **Startup warm-up**: on boot the backend background-warms at most
  116 variants (5 featured backdrops + 5 washes + 48 popular posters,
  AVIF+WebP) at concurrency 3, skipping cached files and ignoring
  failures. Disable with `IMAGE_WARMUP=false`. It obeys the same
  512 MB default storage cap (`IMAGE_CACHE_MAX_MB`) and oldest-first
  eviction as normal traffic, so warm-up cannot grow the disk without
  bound on a small server.

`next/image` is used with `unoptimized` for proxied images: the proxy
already returns the exact size/format, so the Next optimizer would
only add a second fetch and re-encode. The optimizer only handles
local assets; YouTube thumbnails use the proxy like TMDB artwork.

## Loading strategy

- **Priority only where it matters**: first hero backdrop and the
  detail-page backdrop (`fetchPriority="high"`); everything else lazy.
- **Hero rotation is load-gated**: only previous/current/next slides
  are mounted, the next backdrop is preloaded while the current shows,
  and rotation waits until the next image has actually loaded instead
  of crossfading into black. Pauses when the tab is hidden.
- **Intent preload**: hovering/focusing/touching/pressing a card, a
  rail's More link, or a search suggestion preloads that series'
  transition artwork and large poster. The page-transition overlay and
  the detail banner use the *identical* proxy URL, so the image is
  already in the browser cache when the detail page opens.
- **Transition/detail use the wash preset** (780px, ~72 KB WebP), not
  the 1280px backdrop (~169 KB): the detail banner renders at 40%
  opacity under a gradient mask and the transition lasts ~1s, so the
  larger file was pure latency — it often arrived after the transition
  had ended. Only the undimmed full-screen hero uses 1280px.
- **Idle viewport prefetch**: after page load, while the browser is
  idle, the wash image of on-screen cards is warmed with low-priority,
  staggered fetches (at most ~12 queued), so clicks are instant even
  without a hover. Skipped on Save-Data and 2g/slow-2g connections.
- **Upstream priority lanes**: the backend's 6-slot upstream fetch gate
  serves wash/backdrop/poster-lg (navigation artwork) before lazy
  poster-card/thumb/cast fetches, so a hover preload never queues FIFO
  behind a burst of card posters.
- **No layout shift**: fixed aspect-ratio boxes, skeleton + blur
  placeholder while loading.
- **Decode/render cost**: `decoding="async"` on imagery, lazy loading
  below the fold (priority only for the first hero backdrop and the
  detail backdrop), and `content-visibility: auto` on rail sections
  so off-screen rails defer rendering work.

## Caveats

- The very first request for an image still fetches upstream once; on
  a slow local connection that first fetch can be slow, after which it
  is cached on disk for everyone. Startup warm-up covers the featured
  backdrops and popular posters before the first visitor; the
  placeholder-while-revalidate path covers the rest. In production
  (VPS near the CDN) upstream fetches are fast.
- Cache growth is bounded by the 512 MB default cap
  (`IMAGE_CACHE_MAX_MB`) with oldest-first eviction — only images
  actually viewed (or warmed) are stored, never the whole library.
  Deleting `IMAGE_CACHE_DIR` is always safe (it rebuilds on demand).

## Measured before / after

Method (honest estimate, no browser lab in this environment): real
TMDB files fetched and weighed (Breaking Bad backdrop w1280 =
314,597 B JPEG; poster w500 = 93,054 B; wash source w780 = 130,432 B),
converted with the exact sharp settings the proxy uses, multiplied by
the home page's request inventory from the code (5 hero backdrops all
mounted, ~6 section washes at w1280, ~60 posters at w500 across rails
+ grid). Slow-4G time = bytes × 8 / 1.6 Mbps.

| Metric (home, first load) | Before | After |
| --- | --- | --- |
| Image bytes | ~9.0 MB | ~2.4 MB (−73%) |
| Browser requests to image.tmdb.org | ~71 | 0 (own API only) |
| Hero backdrop (each) | 315 KB JPEG, all 5 download at once | 169 KB WebP / 119 KB AVIF, current + next only |
| Poster card (each) | 93 KB (w500 in a 216px card) | 27 KB WebP / 20 KB AVIF (342px) |
| Section wash (each) | 315 KB (w1280, blurred) | 72 KB WebP (780px) |
| First hero image, Slow 4G | ~1.6 s alone, competing with 10 other backdrops/washes | ~0.85 s, priority, no competition |
| All home images, Slow 4G transfer | ~45 s | ~12 s (visible-first far less) |
| Second load | Browser cache only; expiry = CDN again | ~0 network bytes (immutable + ETag) |
| Failure mode | Any of ~71 CDN requests could fail: black hero, empty cards | Upstream fetched once server-side (6-concurrent cap, 5s deadline), then disk-cached; outage serves cache or a generated placeholder while one background retry runs — never a broken image or a long hang |

Portfolio sentence (EN): "I replaced direct TMDB CDN loading with a
self-hosted image proxy (Nest + sharp): preset-sized WebP/AVIF,
disk cache with size-capped eviction, immutable HTTP caching,
load-gated hero rotation and intent preloading — cutting home-page
image bytes ~73% (~9.0 MB → ~2.4 MB), eliminating ~71 third-party
image requests, and making repeat loads ~0 network bytes."

جمله‌ی نمونه‌کار (FA): «بارگذاری مستقیم عکس از CDN تی‌ام‌دی‌بی را با
یک پروکسی تصویر خودمیزبان (Nest + sharp) جایگزین کردم: خروجی
WebP/AVIF در اندازه‌ی دقیق نمایش، کش دیسکی با سقف حجم و حذف
قدیمی‌ترین‌ها، کش HTTP تغییرناپذیر، چرخش هیرو وابسته به لود شدن
عکس بعدی و پیش‌بارگذاری با قصد کاربر؛ حجم عکس‌های صفحه‌ی اصلی
حدود ۷۳٪ کم شد (از حدود ۹ مگابایت به ۲٫۴ مگابایت)، حدود ۷۱ درخواست
به دامنه‌ی خارجی حذف شد و لود دوم تقریباً صفر بایت شبکه مصرف
می‌کند.»

## Honesty notes

- The disk cache fits the current local-first setup. At deploy time
  (currently budget-paused) it needs a persistent volume or object
  storage/CDN in front; on ephemeral disk the cache is lost on
  restart and rebuilds on demand. Production image delivery is not
  claimed solved until that exists.
- First-ever request per image still depends on upstream TMDB
  reachability from the server; the win is it happens once,
  server-side, with retry — not per visitor in the browser.

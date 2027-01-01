/**
 * EndWrap logo (original A): the geometric "E" mark from four rounded rects with the green end dot,
 * plus the "EndWrap" wordmark. Both are inline SVG paths (the wordmark
 * glyphs are outlined from Poppins Bold, OFL), so the logo needs no
 * webfont and renders at first paint with reserved space — no flicker
 * or layout shift in the navbar.
 *
 * The E and the wordmark use `currentColor`: on the site's graphite
 * surfaces they inherit the near-white text colour (the approved
 * #D7DEE2 family), and on a light surface a dark text colour keeps
 * them readable. The end dot always stays #3ECF8E.
 */
const WORDMARK_PATH =
  'M82 0V730H242V0ZM222 0V136H541V0ZM222 303V439H518V303ZM222 594V730H534V594ZM667 0V548H794V313H785Q785 397 806.5 453.0Q828 509 872.0 537.0Q916 565 979 565H986Q1082 565 1132.5 502.5Q1183 440 1183 313V0H1023V322Q1023 366 997.0 394.0Q971 422 927 422Q882 422 854.5 393.5Q827 365 827 319V0ZM1545 -18Q1487 -18 1439.5 3.0Q1392 24 1357.0 61.5Q1322 99 1303.5 150.0Q1285 201 1285 260V283Q1285 342 1302.5 393.0Q1320 444 1353.5 482.5Q1387 521 1434.0 542.5Q1481 564 1539 564Q1605 564 1653.0 535.5Q1701 507 1728.0 451.5Q1755 396 1758 315L1716 354V730H1877V0H1750V227H1772Q1769 149 1739.5 94.0Q1710 39 1660.0 10.5Q1610 -18 1545 -18ZM1585 116Q1622 116 1652.5 132.5Q1683 149 1701.5 181.0Q1720 213 1720 258V295Q1720 339 1701.0 369.0Q1682 399 1651.0 415.0Q1620 431 1584 431Q1544 431 1512.5 410.5Q1481 390 1463.0 354.5Q1445 319 1445 272Q1445 224 1463.0 189.0Q1481 154 1513.0 135.0Q1545 116 1585 116ZM2150 0 1970 730H2139L2280 110L2245 133H2336L2297 110L2406 703H2542L2399 0ZM2585 0 2431 703H2574L2700 110L2662 133H2749L2716 110L2839 730H2999L2839 0ZM3093 0V548H3220V313H3217Q3217 429 3266.5 492.0Q3316 555 3410 555H3431V417H3391Q3325 417 3289.0 381.5Q3253 346 3253 279V0ZM3845 0V162H3818V338Q3818 380 3798.0 401.0Q3778 422 3734 422Q3712 422 3676.0 421.0Q3640 420 3602.0 418.0Q3564 416 3533 414V549Q3556 551 3587.0 553.0Q3618 555 3651.0 556.0Q3684 557 3713 557Q3797 557 3854.5 533.0Q3912 509 3942.0 460.5Q3972 412 3972 336V0ZM3670 -14Q3611 -14 3566.5 7.0Q3522 28 3497.0 67.5Q3472 107 3472 162Q3472 222 3503.0 260.5Q3534 299 3590.0 317.5Q3646 336 3719 336H3836V247H3718Q3676 247 3653.5 226.5Q3631 206 3631 171Q3631 138 3653.5 117.5Q3676 97 3718 97Q3745 97 3766.5 106.5Q3788 116 3802.0 139.0Q3816 162 3818 203L3856 163Q3851 106 3828.5 67.0Q3806 28 3766.5 7.0Q3727 -14 3670 -14ZM4108 -200V548H4235V311L4218 312Q4222 394 4252.0 450.5Q4282 507 4333.0 535.5Q4384 564 4448 564Q4505 564 4551.5 543.0Q4598 522 4631.5 484.5Q4665 447 4682.5 396.5Q4700 346 4700 286V263Q4700 204 4683.0 152.5Q4666 101 4633.5 63.0Q4601 25 4554.5 3.5Q4508 -18 4448 -18Q4386 -18 4336.5 7.5Q4287 33 4257.0 85.5Q4227 138 4224 219L4268 159V-200ZM4403 116Q4444 116 4474.5 136.0Q4505 156 4522.0 192.0Q4539 228 4539 275Q4539 322 4522.0 357.0Q4505 392 4475.0 411.5Q4445 431 4403 431Q4367 431 4335.0 414.0Q4303 397 4283.5 365.5Q4264 334 4264 289V252Q4264 209 4284.5 178.5Q4305 148 4337.0 132.0Q4369 116 4403 116Z';

export function LogoMark({
  className = 'h-[34px] w-[34px]',
}: {
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <rect x="14" y="14" width="16" height="72" rx="3" fill="currentColor" />
      <rect x="14" y="14" width="58" height="15" rx="3" fill="currentColor" />
      <rect x="14" y="43" width="44" height="14" rx="3" fill="currentColor" />
      <rect x="14" y="71" width="40" height="15" rx="3" fill="currentColor" />
      <circle cx="72" cy="78" r="11" fill="#3ECF8E" />
    </svg>
  );
}

interface LogoProps {
  className?: string;
  markClassName?: string;
  wordmarkClassName?: string;
}

/** Mark + wordmark lockup. Accessible name: "EndWrap". */
export function Logo({
  className = '',
  markClassName = 'h-[34px] w-[34px]',
  wordmarkClassName = 'h-[26px]',
}: LogoProps) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-2.5 ${className}`}>
      <LogoMark className={markClassName} />
      <svg
        viewBox="0 0 218.5 44"
        aria-hidden="true"
        className={`aspect-[218.5/44] shrink-0 ${wordmarkClassName}`}
      >
        <path
          transform="matrix(0.04731 0 0 -0.04731 -3.88 34.54)"
          d={WORDMARK_PATH}
          fill="currentColor"
        />
      </svg>
      <span className="sr-only">EndWrap</span>
    </span>
  );
}

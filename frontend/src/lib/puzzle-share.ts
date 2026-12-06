import {
  NETWORK_VARIANTS,
  SHARE_VARIANTS,
  prefetchShareImage,
  shareCard,
  type ShareNetwork,
  type ShareResult,
  type ShareVariant,
} from './share';

export {
  SHARE_VARIANTS,
  NETWORK_VARIANTS,
  type ShareNetwork,
  type ShareVariant,
} from './share';

export const PENDING_SHARE_KEY = 'puzzle_pending_share';

export interface PendingShare {
  network: ShareNetwork;
  puzzleId: number;
  puzzleNumber: number;
  points: number;
}

export const SHARE_TITLE = "I solved this week's series puzzle!";
export const SITE_NAME = 'Only Finished Series';
export const SITE_HOST = 'onlyfinishedseries.com';

export interface ShareCardData {
  guest: boolean;
  points: number;
  total: number | null;
  puzzleNumber: number;
  name: string | null;
  avatar: string | null;
  watchedHours: number | null;
  /** The guess (1-5) that solved the puzzle, or null for a loss. */
  solvedOn: number | null;
  variant: ShareVariant;
}

function clampInt(
  value: string | null,
  min: number,
  max: number,
  fallback = 0,
): number {
  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, Math.floor(numeric)));
}

export function parseShareParams(params: URLSearchParams): ShareCardData {
  const rawVariant = params.get('v');
  const variant: ShareVariant =
    rawVariant === '1x1' || rawVariant === '9x16' || rawVariant === '16x9'
      ? rawVariant
      : '16x9';
  const name = params.get('n')?.trim().slice(0, 40) || null;
  const rawAvatar = params.get('a')?.trim().slice(0, 500) ?? null;
  const avatar =
    rawAvatar &&
    (/^https?:\/\//i.test(rawAvatar) ||
      /^\/avatars\/[a-z0-9-]+\.webp$/i.test(rawAvatar))
      ? rawAvatar
      : null;
  const rawTotal = params.get('tot');
  const rawSolved = params.get('s');
  const solvedNum = rawSolved === null ? NaN : Number(rawSolved);
  const solvedOn =
    Number.isFinite(solvedNum) && solvedNum >= 1 && solvedNum <= 5
      ? Math.floor(solvedNum)
      : null;

  return {
    guest: params.get('g') === '1' || !name,
    points: clampInt(params.get('pts'), 0, 100),
    total: rawTotal === null ? null : clampInt(rawTotal, 0, 10_000_000),
    puzzleNumber: clampInt(params.get('p'), 1, 99_999, 1),
    name,
    avatar,
    watchedHours:
      params.get('h') === null ? null : clampInt(params.get('h'), 0, 1_000_000),
    solvedOn,
    variant,
  };
}

export function shareParams(
  data: Omit<ShareCardData, 'variant'>,
  variant: ShareVariant,
): string {
  const params = new URLSearchParams({
    p: String(data.puzzleNumber),
    pts: String(data.points),
    g: data.guest ? '1' : '0',
    v: variant,
  });

  if (data.total !== null) {
    params.set('tot', String(data.total));
  }

  if (data.name) {
    params.set('n', data.name);
  }

  if (data.avatar) {
    params.set('a', data.avatar);
  }

  if (data.watchedHours !== null) {
    params.set('h', String(data.watchedHours));
  }

  if (data.solvedOn !== null) {
    params.set('s', String(data.solvedOn));
  }

  return params.toString();
}

export function shareImagePath(
  data: Omit<ShareCardData, 'variant'>,
  variant: ShareVariant,
): string {
  return `/puzzles/share-image?${shareParams(data, variant)}`;
}

export function sharePagePath(
  data: Omit<ShareCardData, 'variant'>,
  variant: ShareVariant,
): string {
  return `/puzzles/share?${shareParams(data, variant)}`;
}

export function ordinal(n: number): string {
  const suffix = n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

/** The card headline: a win names the solving guess, a loss invites a retry. */
export function shareHeadline(solvedOn: number | null): string {
  return solvedOn === null
    ? 'Out of guesses — can you crack it?'
    : `Cracked it on my ${ordinal(solvedOn)} guess!`;
}

export type GuessTrailKind = 'missed' | 'solved' | 'unused';

export interface GuessTrailRow {
  guess: number;
  kind: GuessTrailKind;
  /** The text after "Guess N —", e.g. "miss, hint 1 opens". */
  description: string;
}

/**
 * The five rows of the share card's guess trail, from the solving guess.
 * A miss opens the next hint (there are 4 hints, so the 5th miss in a loss
 * ends the game instead of opening one). Never includes the answer, the
 * series name, or any guessed title — only the shape of the trail.
 */
export function guessTrail(solvedOn: number | null): GuessTrailRow[] {
  return Array.from({ length: 5 }, (_, index) => {
    const guess = index + 1;

    if (solvedOn !== null) {
      if (guess < solvedOn) {
        return {
          guess,
          kind: 'missed',
          description: `miss, hint ${guess} opens`,
        };
      }

      if (guess === solvedOn) {
        return { guess, kind: 'solved', description: `that's the one!` };
      }

      return { guess, kind: 'unused', description: 'never needed' };
    }

    if (guess < 5) {
      return {
        guess,
        kind: 'missed',
        description: `miss, hint ${guess} opens`,
      };
    }

    return { guess, kind: 'missed', description: 'miss, out of guesses' };
  });
}

export function buildCaption(
  data: Pick<ShareCardData, 'guest' | 'points' | 'total' | 'puzzleNumber'>,
): string {
  let caption = `I solved this week's series puzzle on ${SITE_NAME} — ${data.points} points for Puzzle #${data.puzzleNumber}!`;

  if (!data.guest && data.total !== null) {
    caption += ` My total so far: ${data.total} points.`;
  }

  return caption;
}

/**
 * The X-only caption: short enough that an X post stays well under 280
 * characters even with a link attached. The full caption (with the total)
 * stays for the other networks. A loss (no solving guess) gets the
 * "couldn't crack it" line instead of claiming a solve.
 */
export function buildXCaption(
  data: Pick<ShareCardData, 'points' | 'puzzleNumber' | 'solvedOn'>,
): string {
  if (data.solvedOn === null) {
    return `I couldn't crack this week's puzzle on ${SITE_NAME} — Puzzle #${data.puzzleNumber}. Can you?`;
  }

  return `I cracked this week's puzzle on ${SITE_NAME} — ${data.points} points for Puzzle #${data.puzzleNumber}!`;
}

export async function shareToNetwork(
  network: ShareNetwork,
  data: Omit<ShareCardData, 'variant'>,
): Promise<ShareResult> {
  const variant = NETWORK_VARIANTS[network];

  return shareCard(network, {
    imagePath: shareImagePath(data, variant),
    pagePath: sharePagePath(data, variant),
    caption: buildCaption(data),
    title: SHARE_TITLE,
    fileName: `puzzle-${data.puzzleNumber}-${variant}.png`,
    xCaption: buildXCaption(data),
    shortPath: '/puzzles',
  });
}

export function prefetchPuzzleShare(
  data: Omit<ShareCardData, 'variant'>,
): void {
  const caption = buildCaption(data);

  for (const variant of Object.keys(SHARE_VARIANTS) as ShareVariant[]) {
    void prefetchShareImage({
      imagePath: shareImagePath(data, variant),
      pagePath: sharePagePath(data, variant),
      caption,
      title: SHARE_TITLE,
      fileName: `puzzle-${data.puzzleNumber}-${variant}.png`,
    });
  }
}

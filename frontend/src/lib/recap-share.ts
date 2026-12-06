import { SITE_NAME } from './puzzle-share';
import {
  NETWORK_VARIANTS,
  SHARE_VARIANTS,
  prefetchShareImage,
  shareCard,
  type ShareNetwork,
  type ShareResult,
  type ShareVariant,
} from './share';

export interface RecapCardData {
  periodLabel: string;
  seriesCount: number;
  hours: number;
  genre: string | null;
  network: string | null;
  longestHours: number | null;
  name: string;
  avatar: string | null;
}

export type RecapShareData = RecapCardData & { variant: ShareVariant };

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

function cleanText(value: string | null, max = 40): string | null {
  return value?.trim().slice(0, max) || null;
}

export function parseRecapShareParams(params: URLSearchParams): RecapShareData {
  const rawVariant = params.get('v');
  const variant: ShareVariant =
    rawVariant === '1x1' || rawVariant === '9x16' || rawVariant === '16x9'
      ? rawVariant
      : '16x9';
  const rawAvatar = params.get('a')?.trim().slice(0, 500) ?? null;
  const avatar =
    rawAvatar &&
    (/^https?:\/\//i.test(rawAvatar) ||
      /^\/avatars\/[a-z0-9-]+\.webp$/i.test(rawAvatar))
      ? rawAvatar
      : null;

  return {
    periodLabel: cleanText(params.get('pl'), 60) ?? 'Watching recap',
    seriesCount: clampInt(params.get('c'), 0, 100_000),
    hours: clampInt(params.get('h'), 0, 1_000_000),
    genre: cleanText(params.get('g')),
    network: cleanText(params.get('n')),
    longestHours:
      params.get('l') === null ? null : clampInt(params.get('l'), 0, 1_000_000),
    name: cleanText(params.get('u')) ?? 'Member',
    avatar,
    variant,
  };
}

export function recapShareParams(
  data: RecapCardData,
  variant: ShareVariant,
): string {
  const params = new URLSearchParams({
    pl: data.periodLabel,
    c: String(data.seriesCount),
    h: String(data.hours),
    u: data.name,
    v: variant,
  });

  if (data.genre) {
    params.set('g', data.genre);
  }

  if (data.network) {
    params.set('n', data.network);
  }

  if (data.longestHours !== null) {
    params.set('l', String(data.longestHours));
  }

  if (data.avatar) {
    params.set('a', data.avatar);
  }

  return params.toString();
}

export function recapShareImagePath(
  data: RecapCardData,
  variant: ShareVariant,
): string {
  return `/recaps/share-image?${recapShareParams(data, variant)}`;
}

export function recapSharePagePath(
  data: RecapCardData,
  variant: ShareVariant,
): string {
  return `/recaps/share?${recapShareParams(data, variant)}`;
}

export function buildRecapCaption(data: RecapCardData): string {
  let caption = `My ${data.periodLabel} watching recap on ${SITE_NAME} — ${data.seriesCount} series finished, ≈ ${data.hours} hours watched`;

  if (data.genre) {
    caption += ` · top genre ${data.genre}`;
  }

  if (data.network) {
    caption += ` · top network ${data.network}`;
  }

  return `${caption}.`;
}

/**
 * The X-only recap caption: the period is capped and the top genre/network
 * lines are dropped, so an X post stays well under 280 characters even with
 * a link attached. The full caption stays for the other networks.
 */
export function buildRecapXCaption(data: RecapCardData): string {
  const period = data.periodLabel.trim().slice(0, 30);

  return `My ${period} watching recap on ${SITE_NAME} — ${data.seriesCount} series finished, ≈ ${data.hours} hours watched.`;
}

export async function shareRecapToNetwork(
  network: ShareNetwork,
  data: RecapCardData,
): Promise<ShareResult> {
  const variant = NETWORK_VARIANTS[network];

  return shareCard(network, {
    imagePath: recapShareImagePath(data, variant),
    pagePath: recapSharePagePath(data, variant),
    caption: buildRecapCaption(data),
    title: `My ${data.periodLabel} watching recap`,
    fileName: `recap-${data.periodLabel.replace(/\s+/g, '-').toLowerCase()}-${variant}.png`,
    xCaption: buildRecapXCaption(data),
    shortPath: '/',
  });
}

export function prefetchRecapShare(data: RecapCardData): void {
  const caption = buildRecapCaption(data);
  const title = `My ${data.periodLabel} watching recap`;

  for (const variant of Object.keys(SHARE_VARIANTS) as ShareVariant[]) {
    void prefetchShareImage({
      imagePath: recapShareImagePath(data, variant),
      pagePath: recapSharePagePath(data, variant),
      caption,
      title,
      fileName: `recap-${data.periodLabel.replace(/\s+/g, '-').toLowerCase()}-${variant}.png`,
    });
  }
}

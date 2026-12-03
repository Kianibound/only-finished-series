const FALLBACK_SITE_URL = 'http://localhost:3001';

export function getSiteUrl(): string {
  const configured =
    process.env.WEB_BASE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim();

  return (
    configured && configured.length > 0 ? configured : FALLBACK_SITE_URL
  ).replace(/\/+$/, '');
}

export function getSiteHost(): string {
  try {
    return new URL(getSiteUrl()).host;
  } catch {
    return 'localhost:3001';
  }
}

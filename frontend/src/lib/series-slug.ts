function slugify(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function buildSeriesSlug(title: string, tmdbId: number): string {
  return `${slugify(title) || 'series'}-${tmdbId}`;
}

export function buildSeriesSlugFromSeries(
  originalTitle: string | null | undefined,
  title: string | null | undefined,
  tmdbId: number,
): string {
  const slug = slugify(originalTitle ?? '') || slugify(title ?? '');

  return `${slug || 'series'}-${tmdbId}`;
}

export function parseSeriesTmdbId(slug: string): number | null {
  const match = /-(\d+)$/.exec(slug);

  if (!match) {
    return null;
  }

  const tmdbId = Number(match[1]);
  return Number.isInteger(tmdbId) && tmdbId > 0 ? tmdbId : null;
}

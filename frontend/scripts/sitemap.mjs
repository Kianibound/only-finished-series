import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const API_URL = (
  process.env.API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3000'
).replace(/\/+$/, '');
const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3001'
).replace(/\/+$/, '');
const PAGE_SIZE = 50;
const STATIC_PATHS = ['/', '/top-100', '/watchlist', '/auth/login'];

function slugifyTitle(value) {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function buildSeriesSlug(originalTitle, title, tmdbId) {
  const slug = slugifyTitle(originalTitle ?? '') || slugifyTitle(title ?? '');

  return `${slug || 'series'}-${tmdbId}`;
}

function escapeXml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

async function fetchAllSeries() {
  const items = [];
  let page = 1;
  let totalPages = 1;

  while (page <= totalPages) {
    const response = await fetch(
      `${API_URL}/series?page=${page}&limit=${PAGE_SIZE}`,
    );

    if (!response.ok) {
      throw new Error(`GET /series failed with status ${response.status}`);
    }

    const data = await response.json();
    items.push(...data.items);
    totalPages = data.totalPages;
    page += 1;
  }

  return items;
}

function renderSitemap(series) {
  const staticEntries = STATIC_PATHS.map(
    (path) =>
      `  <url>\n    <loc>${escapeXml(`${SITE_URL}${path}`)}</loc>\n  </url>`,
  );
  const seriesEntries = series.map(
    (item) =>
      `  <url>\n    <loc>${escapeXml(
        `${SITE_URL}/series/${buildSeriesSlug(
          item.originalTitle,
          item.title,
          item.tmdbId,
        )}`,
      )}</loc>\n  </url>`,
  );

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticEntries,
    ...seriesEntries,
    '</urlset>',
    '',
  ].join('\n');
}

async function main() {
  const series = await fetchAllSeries();
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const outputPath = resolve(root, 'public', 'sitemap.xml');

  await mkdir(dirname(outputPath), { recursive: true });
  await writeFile(outputPath, renderSitemap(series), 'utf8');

  console.log(
    `Wrote ${series.length + STATIC_PATHS.length} URLs to public/sitemap.xml`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

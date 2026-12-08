import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { SeriesImportData } from './import.types';
import type { OmdbTiebreaker } from './omdb.types';
import type { TvmazeVerificationData } from './tvmaze.types';
import type { VerificationIssue } from './verification.types';

const REVIEW_HEADER = `# Import Review

Mismatches between TMDB and TVmaze. These series were not imported.
Review them manually.

`;

export interface ReviewEntryInput {
  series: SeriesImportData;
  tvmaze: TvmazeVerificationData | null;
  issues: VerificationIssue[];
  omdb: OmdbTiebreaker;
}

function isNotFoundError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'ENOENT'
  );
}

function formatValue(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') {
    return 'n/a';
  }

  return String(value);
}

function formatOmdb(omdb: OmdbTiebreaker): string {
  if (!omdb.configured) {
    return 'not configured';
  }

  if (!omdb.found) {
    return `not found${omdb.error ? ` (${omdb.error})` : ''}`;
  }

  return `${omdb.title ?? 'unknown'} — Year ${formatValue(
    omdb.year,
  )}, ${formatValue(omdb.totalSeasons)} seasons`;
}

function reviewMarker(tmdbId: number): string {
  return `<!-- tmdb:${tmdbId} -->`;
}

export function buildReviewEntry(input: ReviewEntryInput): string {
  const { series, tvmaze, issues, omdb } = input;
  const tvmazeLookupIssue = issues.find((issue) => issue.field === 'tvmaze');
  const titleOnlyIssue = issues.find(
    (issue) =>
      issue.field === 'status' && issue.tmdbValue === 'title-only match',
  );
  const tvmazeMatch = tvmaze
    ? `${tvmaze.name} (TVmaze ${tvmaze.id})`
    : (tvmazeLookupIssue?.tvmazeValue ?? 'not found');
  // The Status line alone cannot explain why the entry exists: a
  // title-only TVmaze match renders as agreeing values (e.g. ENDED /
  // Ended) even though the match type is the real reason. Record it so
  // the file does not look like a missed match.
  const matchReason = !tvmaze
    ? 'TVmaze not found'
    : titleOnlyIssue
      ? 'title-only — TVmaze found by title, not by exact ID'
      : null;
  const matchLine = matchReason ? `- Match: ${matchReason}\n` : '';

  return `## ${series.title} (TMDB ${series.tmdbId})

TVmaze match: ${tvmazeMatch}
${matchLine}- Status: TMDB \`${series.status}\` / TVmaze \`${formatValue(tvmaze?.status)}\`
- Seasons: TMDB \`${series.seasonCount}\` / TVmaze \`${formatValue(
    tvmaze?.seasonCount,
  )}\`
- Episodes: TMDB \`${series.episodeCount}\` / TVmaze \`${formatValue(
    tvmaze?.episodeCount,
  )}\`
- First air year: TMDB \`${formatValue(
    series.firstAirYear,
  )}\` / TVmaze \`${formatValue(tvmaze?.firstAirYear)}\`
- OMDb: ${formatOmdb(omdb)}
${reviewMarker(series.tmdbId)}
`;
}

export interface ParsedReviewEntry {
  tmdbId: number;
  title: string;
  raw: string;
}

const MARKER_PATTERN = /<!-- tmdb:(\d+) -->/;
const TITLE_PATTERN = /^## (.*) \(TMDB \d+\)/m;

export function parseReviewEntries(text: string): ParsedReviewEntry[] {
  const entries: ParsedReviewEntry[] = [];

  for (const chunk of text.split(/\n(?=## )/)) {
    const marker = MARKER_PATTERN.exec(chunk);

    if (!marker) {
      continue;
    }

    const title = TITLE_PATTERN.exec(chunk)?.[1]?.trim();

    entries.push({
      tmdbId: Number(marker[1]),
      title: title ?? `TMDB ${marker[1]}`,
      raw: chunk.trim(),
    });
  }

  return entries;
}

/** Only the re-verify script writes this file back (unresolved entries only). */
export async function rewriteReviewFile(
  filePath: string,
  entries: string[],
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });

  const content =
    entries.length > 0
      ? `${REVIEW_HEADER}${entries.join('\n\n')}\n`
      : REVIEW_HEADER;

  await writeFile(filePath, content, 'utf8');
}

export async function appendReviewEntry(
  filePath: string,
  input: ReviewEntryInput,
): Promise<boolean> {
  let existing = '';

  try {
    existing = await readFile(filePath, 'utf8');
  } catch (error) {
    if (!isNotFoundError(error)) {
      throw error;
    }
  }

  if (existing.includes(reviewMarker(input.series.tmdbId))) {
    return false;
  }

  await mkdir(dirname(filePath), { recursive: true });

  const header = existing.length === 0 ? REVIEW_HEADER : '';
  const separator = existing.length > 0 && !existing.endsWith('\n') ? '\n' : '';

  await appendFile(
    filePath,
    `${separator}${header}${buildReviewEntry(input)}\n`,
    'utf8',
  );

  return true;
}

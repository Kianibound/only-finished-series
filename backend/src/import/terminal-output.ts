import type { ReviewSweepSummary, WeeklyCheckSummary } from './import.types';

/**
 * Tiny zero-dependency terminal output helper for CLI scripts.
 *
 * Colors are only used when stdout is a TTY and NO_COLOR is not set, so
 * piped or redirected output stays clean plain text. Progress is a single
 * in-place line on a TTY (`\r`) and a short line every 10 items otherwise,
 * so piped logs stay readable instead of flooding with one line per item.
 */

const ANSI = {
  reset: '\u001b[0m',
  bold: '\u001b[1m',
  dim: '\u001b[2m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  red: '\u001b[31m',
  cyan: '\u001b[36m',
} as const;

export function isColorEnabled(): boolean {
  return process.stdout.isTTY === true && !('NO_COLOR' in process.env);
}

function paint(code: string, text: string, enabled: boolean): string {
  return enabled ? `${code}${text}${ANSI.reset}` : text;
}

export function green(text: string, enabled = isColorEnabled()): string {
  return paint(ANSI.green, text, enabled);
}

export function yellow(text: string, enabled = isColorEnabled()): string {
  return paint(ANSI.yellow, text, enabled);
}

export function red(text: string, enabled = isColorEnabled()): string {
  return paint(ANSI.red, text, enabled);
}

export function cyan(text: string, enabled = isColorEnabled()): string {
  return paint(ANSI.cyan, text, enabled);
}

export function dim(text: string, enabled = isColorEnabled()): string {
  return paint(ANSI.dim, text, enabled);
}

export function bold(text: string, enabled = isColorEnabled()): string {
  return paint(ANSI.bold, text, enabled);
}

export interface WeeklyCheckHeaderOptions {
  since: string;
  sinceDays: number;
  dryRun: boolean;
  /** UTC date the window ends on; defaults to today. Test hook. */
  today?: string;
  colors?: boolean;
}

export function formatWeeklyCheckHeader(
  options: WeeklyCheckHeaderOptions,
): string {
  const enabled = options.colors ?? isColorEnabled();
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const title =
    `Weekly check — finding series that finished in the last ` +
    `${options.sinceDays} days`;
  const windowLine = `Window: ${options.since} → ${today}`;
  const dryRunNote = options.dryRun
    ? ' · Dry run — nothing will be imported'
    : '';

  return `${bold(title, enabled)}\n${dim(windowLine + dryRunNote, enabled)}`;
}

function shortenName(name: string, maxLength = 40): string {
  if (name.length <= maxLength) {
    return name;
  }

  return `${name.slice(0, maxLength - 1)}…`;
}

export function formatProgressLine(
  current: number,
  total: number,
  name: string,
  options: { colors?: boolean } = {},
): string {
  const enabled = options.colors ?? isColorEnabled();

  return `${cyan(`Checking ${current}/${total}`, enabled)} · ${shortenName(
    name,
  )}`;
}

interface ProgressState {
  lastLength: number;
  lastPrinted: number;
  active: boolean;
}

const progressStates = new WeakMap<NodeJS.WriteStream, ProgressState>();

function progressState(stream: NodeJS.WriteStream): ProgressState {
  let state = progressStates.get(stream);

  if (!state) {
    state = { lastLength: 0, lastPrinted: 0, active: false };
    progressStates.set(stream, state);
  }

  return state;
}

/**
 * Render one progress update. On a TTY the line rewrites itself in place;
 * when piped, a short line is written every 10 items and on the last one.
 */
export function printProgress(
  current: number,
  total: number,
  name: string,
  stream: NodeJS.WriteStream = process.stdout,
): void {
  const state = progressState(stream);
  const line = formatProgressLine(current, total, name);

  if (stream.isTTY === true) {
    const padding = ' '.repeat(Math.max(0, state.lastLength - line.length));
    stream.write(`\r${line}${padding}`);
    state.lastLength = line.length;
    state.active = true;
    return;
  }

  if (
    (current % 10 === 0 || current >= total) &&
    state.lastPrinted !== current
  ) {
    stream.write(`${line}\n`);
    state.lastPrinted = current;
  }
}

/** Close an in-place progress line (no-op when none is active). */
export function finishProgress(
  stream: NodeJS.WriteStream = process.stdout,
): void {
  const state = progressState(stream);

  if (state.active) {
    stream.write('\n');
    state.active = false;
    state.lastLength = 0;
  }
}

/**
 * Print a full line, closing an in-place progress line first so the two
 * never share a row.
 */
export function printLine(
  text: string,
  stream: NodeJS.WriteStream = process.stdout,
): void {
  const state = progressState(stream);

  if (state.active) {
    stream.write('\n');
    state.active = false;
    state.lastLength = 0;
  }

  stream.write(`${text}\n`);
}

export interface WeeklyCheckSummaryOptions {
  dryRun: boolean;
  colors?: boolean;
}

/**
 * Full final block for the weekly check, telling the story stage by
 * stage, in order: new candidates → skipped early → checked → added
 * (with the numbered names list) → sent to the review list. The split
 * counts come from the summary (`mappingSkipped` / `reviewListed` on
 * WeeklyCheckSummary); `skipped` stays the total of both and is not
 * shown separately, so no number is ever counted twice.
 */
export function formatWeeklyCheckSummary(
  summary: WeeklyCheckSummary,
  options: WeeklyCheckSummaryOptions,
): string {
  const enabled = options.colors ?? isColorEnabled();
  const imported = summary.importedSeries ?? [];
  const wouldCheck = summary.wouldCheck ?? [];
  const mappingSkipped = summary.mappingSkipped ?? 0;
  const reviewListed = summary.reviewListed ?? 0;
  const lines: string[] = [];

  lines.push(dim('─'.repeat(48), enabled));

  if (options.dryRun) {
    lines.push(
      bold(
        `Dry run — ${summary.newCandidates} series would be checked`,
        enabled,
      ),
    );
    lines.push(
      `Found: ${summary.discovered} · Already in your library: ` +
        `${summary.alreadyKnown} · New: ${summary.newCandidates}`,
    );

    if (wouldCheck.length > 0) {
      lines.push('');
      lines.push('Would check:');
      wouldCheck.forEach((series, index) => {
        lines.push(`  ${index + 1}. ${series.name} (${series.tmdbId})`);
      });
    }

    lines.push('');
    lines.push(dim('Run without --dry-run to import them.', enabled));
    return lines.join('\n');
  }

  lines.push(
    bold(
      summary.imported > 0
        ? `Done — ${summary.imported} new series added to your library`
        : 'Done — no new series added this time',
      enabled,
    ),
  );
  lines.push(`${summary.newCandidates} new series to check`);
  lines.push(
    `${mappingSkipped} skipped early — not finished yet or missing info`,
  );
  lines.push(`${summary.mapped} checked`);
  lines.push(`${summary.imported} added to your library`);

  if (imported.length > 0) {
    lines.push('');
    imported.forEach((series, index) => {
      lines.push(`  ${index + 1}. ${series.name} (${series.tmdbId})`);
    });
  }

  lines.push(
    `${reviewListed} sent to the review list — see ` +
      'backend/data/import-review.md',
  );

  if (summary.stoppedReason) {
    lines.push('');
    lines.push(`Stopped early: ${summary.stoppedReason}`);
  }

  if (summary.checkpointRemaining) {
    lines.push(
      `${summary.checkpointRemaining} series saved in the checkpoint — ` +
        'run with --resume to continue them.',
    );
  } else if (summary.failed > 0) {
    lines.push('');
    lines.push(
      `${summary.failed} could not be processed — run the check again ` +
        'to retry them.',
    );
  }

  return lines.join('\n');
}

export interface ReviewSweepHeaderOptions {
  total: number;
  dryRun: boolean;
  colors?: boolean;
}

export function formatReviewSweepHeader(
  options: ReviewSweepHeaderOptions,
): string {
  const enabled = options.colors ?? isColorEnabled();
  const title =
    'Review sweep — re-checking status-only entries in the review list';
  const totalLine = `${options.total} entries in the review list`;
  const dryRunNote = options.dryRun
    ? ' · Dry run — nothing will be imported'
    : '';

  return `${bold(title, enabled)}\n${dim(totalLine + dryRunNote, enabled)}`;
}

export interface ReviewSweepSummaryOptions {
  dryRun: boolean;
  colors?: boolean;
}

/**
 * Full final block for the review sweep, telling the story stage by
 * stage, in order: status-only candidates found → re-checked live →
 * added (with the numbered names list) → still in the review list.
 * `checked` counts every candidate the sweep attempted live, including
 * the ones that failed (those are also counted in `failed`).
 */
export function formatReviewSweepSummary(
  summary: ReviewSweepSummary,
  options: ReviewSweepSummaryOptions,
): string {
  const enabled = options.colors ?? isColorEnabled();
  const imported = summary.importedSeries ?? [];
  const wouldImport = summary.wouldImport ?? [];
  const statusOnly = summary.statusOnlyCandidates ?? 0;
  const noMatch = summary.noMatchCandidates ?? 0;
  const transient = summary.transientCandidates ?? 0;
  const lines: string[] = [];

  lines.push(dim('─'.repeat(48), enabled));

  if (options.dryRun) {
    lines.push(
      bold(
        `Dry run — ${wouldImport.length} of ${summary.candidates} ` +
          'candidates would be imported',
        enabled,
      ),
    );
    lines.push(
      `${summary.total} entries in the review list · ` +
        `${statusOnly} status-only · ${noMatch} TVmaze-not-found · ` +
        `${transient} lookup-error · ${summary.checked} re-checked live`,
    );

    if (wouldImport.length > 0) {
      lines.push('');
      lines.push('Would import:');
      wouldImport.forEach((series, index) => {
        lines.push(`  ${index + 1}. ${series.name} (${series.tmdbId})`);
      });
    }

    lines.push('');
    lines.push(dim('Run without --dry-run to import them.', enabled));
    return lines.join('\n');
  }

  lines.push(
    bold(
      summary.imported > 0
        ? `Done — ${summary.imported} series added to your library`
        : 'Done — no series added this time',
      enabled,
    ),
  );
  lines.push(`${statusOnly} status-only candidates found`);
  lines.push(`${noMatch} TVmaze-not-found candidates found`);
  lines.push(`${transient} lookup-error candidates found`);
  lines.push(`${summary.checked} re-checked live against TVmaze and IMDb`);
  lines.push(`${summary.imported} added to your library`);

  if (imported.length > 0) {
    lines.push('');
    imported.forEach((series, index) => {
      lines.push(`  ${index + 1}. ${series.name} (${series.tmdbId})`);
    });
  }

  lines.push(
    `${summary.stillInReview} still in the review list — see ` +
      'backend/data/import-review.md',
  );

  if (summary.failed > 0) {
    lines.push('');
    lines.push(
      `${summary.failed} could not be processed — run the sweep again ` +
        'to retry them.',
    );
  }

  return lines.join('\n');
}

import { describe, expect, it } from 'vitest';
import type { ReviewSweepSummary, WeeklyCheckSummary } from './import.types';
import {
  finishProgress,
  formatProgressLine,
  formatReviewSweepHeader,
  formatReviewSweepSummary,
  formatWeeklyCheckHeader,
  formatWeeklyCheckSummary,
  printLine,
  printProgress,
} from './terminal-output';

function makeStream(isTTY: boolean) {
  const written: string[] = [];
  const stream = {
    isTTY,
    write(chunk: string): boolean {
      written.push(chunk);
      return true;
    },
  } as unknown as NodeJS.WriteStream;

  return { stream, written };
}

describe('formatWeeklyCheckHeader', () => {
  it('shows the window and the dry-run note', () => {
    const header = formatWeeklyCheckHeader({
      since: '2026-11-24',
      sinceDays: 14,
      dryRun: true,
      today: '2026-12-08',
      colors: false,
    });

    expect(header).toContain(
      'Weekly check — finding series that finished in the last 14 days',
    );
    expect(header).toContain('Window: 2026-11-24 → 2026-12-08');
    expect(header).toContain('Dry run — nothing will be imported');
    expect(header).not.toContain('\u001b');
  });

  it('omits the dry-run note on a real run and uses bold when colored', () => {
    const header = formatWeeklyCheckHeader({
      since: '2026-12-01',
      sinceDays: 7,
      dryRun: false,
      today: '2026-12-08',
      colors: true,
    });

    expect(header).toContain('last 7 days');
    expect(header).not.toContain('Dry run');
    expect(header).toContain('\u001b[1m');
  });
});

describe('formatWeeklyCheckSummary', () => {
  const summary: WeeklyCheckSummary = {
    discovered: 101,
    mapped: 75,
    imported: 11,
    skipped: 84,
    failed: 0,
    importedSeries: [
      { tmdbId: 1, name: 'Show One' },
      { tmdbId: 2, name: 'Show Two' },
    ],
    alreadyKnown: 6,
    newCandidates: 95,
    mappingSkipped: 20,
    reviewListed: 64,
  };

  it('tells the story stage by stage, in order', () => {
    const block = formatWeeklyCheckSummary(summary, {
      dryRun: false,
      colors: false,
    });
    const lines = block.split('\n');

    expect(block).toContain('Done — 11 new series added to your library');
    expect(block).toContain('95 new series to check');
    expect(block).toContain(
      '20 skipped early — not finished yet or missing info',
    );
    expect(block).toContain('75 checked');
    expect(block).toContain('11 added to your library');
    expect(block).toContain('  1. Show One (1)');
    expect(block).toContain('  2. Show Two (2)');
    expect(block).toContain(
      '64 sent to the review list — see backend/data/import-review.md',
    );
    expect(block).not.toContain('\u001b');

    const stageOrder = [
      '95 new series to check',
      '20 skipped early',
      '75 checked',
      '11 added to your library',
      '1. Show One (1)',
      '64 sent to the review list',
    ].map((text) => lines.findIndex((line) => line.includes(text)));

    expect(stageOrder).toEqual([...stageOrder].sort((a, b) => a - b));
  });

  it('says so plainly when nothing was imported', () => {
    const block = formatWeeklyCheckSummary(
      {
        ...summary,
        mapped: 0,
        imported: 0,
        importedSeries: [],
        skipped: 0,
        newCandidates: 0,
        mappingSkipped: 0,
        reviewListed: 0,
      },
      { dryRun: false, colors: false },
    );

    expect(block).toContain('Done — no new series added this time');
    expect(block).toContain('0 new series to check');
    expect(block).toContain('0 added to your library');
    expect(block).toContain('0 sent to the review list');
    expect(block).not.toContain('Show One');
  });

  it('dry run lists the candidates it would check', () => {
    const block = formatWeeklyCheckSummary(
      {
        ...summary,
        mapped: 0,
        imported: 0,
        skipped: 0,
        importedSeries: [],
        mappingSkipped: 0,
        reviewListed: 0,
        wouldCheck: [
          { tmdbId: 1, name: 'Ended Show' },
          { tmdbId: 3, name: 'Canceled Show' },
        ],
      },
      { dryRun: true, colors: false },
    );

    expect(block).toContain('Dry run — 95 series would be checked');
    expect(block).toContain('Would check:');
    expect(block).toContain('  1. Ended Show (1)');
    expect(block).toContain('  2. Canceled Show (3)');
    expect(block).toContain('Run without --dry-run to import them.');
    expect(block).not.toContain('added to your library');
  });
});

describe('formatReviewSweepHeader', () => {
  it('shows the total and the dry-run note', () => {
    const header = formatReviewSweepHeader({
      total: 1963,
      dryRun: true,
      colors: false,
    });

    expect(header).toContain(
      'Review sweep — re-checking status-only entries in the review list',
    );
    expect(header).toContain('1963 entries in the review list');
    expect(header).toContain('Dry run — nothing will be imported');
    expect(header).not.toContain('\u001b');
  });

  it('omits the dry-run note on a real run', () => {
    const header = formatReviewSweepHeader({
      total: 1963,
      dryRun: false,
      colors: false,
    });

    expect(header).not.toContain('Dry run');
  });
});

describe('formatReviewSweepSummary', () => {
  const summary: ReviewSweepSummary = {
    total: 1963,
    candidates: 40,
    statusOnlyCandidates: 32,
    noMatchCandidates: 8,
    transientCandidates: 5,
    checked: 40,
    imported: 11,
    failed: 0,
    importedSeries: [
      { tmdbId: 270429, name: 'Silent Echoes' },
      { tmdbId: 2, name: 'Show Two' },
    ],
    wouldImport: [],
    stillInReview: 1952,
  };

  it('tells the story stage by stage, in order', () => {
    const block = formatReviewSweepSummary(summary, {
      dryRun: false,
      colors: false,
    });
    const lines = block.split('\n');

    expect(block).toContain('Done — 11 series added to your library');
    expect(block).toContain('32 status-only candidates found');
    expect(block).toContain('8 TVmaze-not-found candidates found');
    expect(block).toContain('5 lookup-error candidates found');
    expect(block).toContain('40 re-checked live against TVmaze and IMDb');
    expect(block).toContain('11 added to your library');
    expect(block).toContain('  1. Silent Echoes (270429)');
    expect(block).toContain('  2. Show Two (2)');
    expect(block).toContain(
      '1952 still in the review list — see backend/data/import-review.md',
    );
    expect(block).not.toContain('\u001b');

    const stageOrder = [
      '32 status-only candidates found',
      '8 TVmaze-not-found candidates found',
      '40 re-checked live against TVmaze and IMDb',
      '11 added to your library',
      '1. Silent Echoes (270429)',
      '1952 still in the review list',
    ].map((text) => lines.findIndex((line) => line.includes(text)));

    expect(stageOrder).toEqual([...stageOrder].sort((a, b) => a - b));
  });

  it('says so plainly when nothing was imported and shows failures', () => {
    const block = formatReviewSweepSummary(
      {
        ...summary,
        candidates: 0,
        statusOnlyCandidates: 0,
        noMatchCandidates: 0,
        checked: 0,
        imported: 0,
        importedSeries: [],
        failed: 2,
        stillInReview: 1963,
      },
      { dryRun: false, colors: false },
    );

    expect(block).toContain('Done — no series added this time');
    expect(block).toContain('0 status-only candidates found');
    expect(block).toContain('0 TVmaze-not-found candidates found');
    expect(block).toContain('0 added to your library');
    expect(block).toContain('1963 still in the review list');
    expect(block).toContain(
      '2 could not be processed — run the sweep again to retry them.',
    );
    expect(block).not.toContain('Silent Echoes');
  });

  it('dry run lists the candidates it would import', () => {
    const block = formatReviewSweepSummary(
      {
        ...summary,
        imported: 0,
        importedSeries: [],
        wouldImport: [
          { tmdbId: 270429, name: 'Silent Echoes' },
          { tmdbId: 3, name: 'Canceled Show' },
        ],
        stillInReview: 1961,
      },
      { dryRun: true, colors: false },
    );

    expect(block).toContain('Dry run — 2 of 40 candidates would be imported');
    expect(block).toContain(
      '1963 entries in the review list · 32 status-only · ' +
        '8 TVmaze-not-found · 5 lookup-error · 40 re-checked live',
    );
    expect(block).toContain('Would import:');
    expect(block).toContain('  1. Silent Echoes (270429)');
    expect(block).toContain('  2. Canceled Show (3)');
    expect(block).toContain('Run without --dry-run to import them.');
    expect(block).not.toContain('added to your library');
  });
});

describe('formatProgressLine', () => {
  it('shows the counter and the current series', () => {
    expect(formatProgressLine(23, 95, 'Suraag 2.0', { colors: false })).toBe(
      'Checking 23/95 · Suraag 2.0',
    );
  });

  it('truncates long names', () => {
    const line = formatProgressLine(1, 2, 'A'.repeat(50), { colors: false });

    expect(line).toContain('…');
    expect(line).not.toContain('A'.repeat(50));
  });
});

describe('printProgress', () => {
  it('writes a short line every 10 items when piped', () => {
    const { stream, written } = makeStream(false);

    for (let current = 1; current <= 25; current += 1) {
      printProgress(current, 25, `Show ${current}`, stream);
    }

    expect(written).toHaveLength(3);
    expect(written[0]).toContain('Checking 10/25');
    expect(written[1]).toContain('Checking 20/25');
    expect(written[2]).toContain('Checking 25/25');
  });

  it('rewrites one line in place on a TTY and closes it on finish', () => {
    const { stream, written } = makeStream(true);

    printProgress(1, 10, 'Show One', stream);
    printProgress(2, 10, 'Show Two', stream);
    finishProgress(stream);

    expect(written[0]?.startsWith('\r')).toBe(true);
    expect(written[0]).toContain('Checking 1/10');
    expect(written[1]?.startsWith('\r')).toBe(true);
    expect(written[1]).toContain('Checking 2/10');
    expect(written[2]).toBe('\n');
  });

  it('printLine closes an active progress line first', () => {
    const { stream, written } = makeStream(true);

    printProgress(1, 10, 'Show One', stream);
    printLine('✓ Imported: Show One', stream);

    expect(written[1]).toBe('\n');
    expect(written[2]).toBe('✓ Imported: Show One\n');
  });
});

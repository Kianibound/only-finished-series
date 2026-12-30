import type {
  EndingKind,
  EndingSatisfaction,
  JourneyWorth,
} from '../generated/prisma/client';
import type { PrismaService } from '../database/prisma.service';

/**
 * Ending votes — public summary rules (the single documented place).
 *
 * Voters answer three independent questions about a finished series:
 * how the ending lands (closed / open / unfinished), how satisfying it
 * was (satisfied / mixed / unsatisfied), and whether the journey was
 * worth it (yes / maybe / no). Only users who marked the series
 * watched may vote (enforced in EndingVotesService).
 *
 * Honesty threshold: percentages and the sentence are shown only from
 * ENDING_VOTE_THRESHOLD votes up. Below that the summary carries just
 * the count, so a handful of votes cannot fake a consensus (same idea
 * as the old community-average threshold, but per question).
 *
 * Percentages are plain Math.round shares of the total vote count, so
 * each trio sums to ~100 (99-101 after rounding).
 *
 * Sentence rules, per question independently:
 * - A label is "dominant" when it is the unique most-voted label AND
 *   holds at least half of all votes (>= 50%). An exact 50/50 tie has
 *   no unique winner, so it counts as split, not dominant.
 * - Dominant labels become clauses in one "Most viewers say ..."
 *   sentence (e.g. "Most viewers say the ending is closed,
 *   satisfying, and the journey was worth it.").
 * - Questions with no dominant label are named honestly in a
 *   "Viewers are split on ..." sentence instead of inventing a
 *   majority (e.g. "Viewers are split on the ending.").
 * The two sentences combine when some questions have a majority and
 * others are split.
 */
export const ENDING_VOTE_THRESHOLD = 10;

export interface EndingVotePercentages {
  closed: number;
  open: number;
  unfinished: number;
  satisfied: number;
  mixed: number;
  unsatisfied: number;
  worthYes: number;
  worthMaybe: number;
  worthNo: number;
}

export interface EndingVoteSummary {
  count: number;
  threshold: number;
  percentages: EndingVotePercentages | null;
  sentence: string | null;
}

export interface MyEndingVote {
  ending: EndingKind;
  satisfaction: EndingSatisfaction;
  worthIt: JourneyWorth;
}

export interface MyEndingVoteResponse {
  vote: MyEndingVote | null;
}

/** One row of the groupBy over all three answer columns. */
export interface EndingVoteGroupRow {
  ending: EndingKind;
  satisfaction: EndingSatisfaction;
  worthIt: JourneyWorth;
  _count: { _all: number };
}

type Counts<T extends string> = Record<T, number>;

function dominantLabel<T extends string>(
  counts: Counts<T>,
  total: number,
): T | null {
  let best: T | null = null;
  let bestCount = 0;
  let tied = false;

  for (const [label, count] of Object.entries(counts) as Array<[T, number]>) {
    if (count > bestCount) {
      best = label;
      bestCount = count;
      tied = false;
    } else if (count === bestCount && count > 0) {
      tied = true;
    }
  }

  if (best === null || tied || bestCount * 2 < total) {
    return null;
  }

  return best;
}

const ENDING_CLAUSE: Record<EndingKind, string> = {
  CLOSED: 'the ending is closed',
  OPEN: 'the ending is open',
  UNFINISHED: 'the ending is unfinished',
};

/** Adjective form, used when it rides on the ending clause. */
const SATISFACTION_ADJECTIVE: Record<EndingSatisfaction, string> = {
  SATISFIED: 'satisfying',
  MIXED: 'mixed',
  UNSATISFIED: 'unsatisfying',
};

/** Standalone clause form, used when the ending question is split. */
const SATISFACTION_CLAUSE: Record<EndingSatisfaction, string> = {
  SATISFIED: 'it is satisfying',
  MIXED: 'feelings about it are mixed',
  UNSATISFIED: 'it is unsatisfying',
};

const WORTH_CLAUSE: Record<JourneyWorth, string> = {
  YES: 'the journey was worth it',
  MAYBE: 'the journey might be worth it',
  NO: 'the journey was not worth it',
};

function joinList(parts: string[], conjunction: string): string {
  if (parts.length <= 1) {
    return parts[0] ?? '';
  }

  if (parts.length === 2) {
    return `${parts[0]}${conjunction}${parts[1]}`;
  }

  return `${parts.slice(0, -1).join(', ')},${conjunction}${parts[parts.length - 1]}`;
}

function buildSentence(
  ending: EndingKind | null,
  satisfaction: EndingSatisfaction | null,
  worthIt: JourneyWorth | null,
): string {
  const clauses: string[] = [];

  if (ending !== null) {
    // "the ending is closed, satisfying" reads as one clause; the
    // satisfaction answer only needs its own clause when the ending
    // question itself is split.
    clauses.push(
      satisfaction !== null
        ? `${ENDING_CLAUSE[ending]}, ${SATISFACTION_ADJECTIVE[satisfaction]}`
        : ENDING_CLAUSE[ending],
    );
  } else if (satisfaction !== null) {
    clauses.push(SATISFACTION_CLAUSE[satisfaction]);
  }

  if (worthIt !== null) {
    clauses.push(WORTH_CLAUSE[worthIt]);
  }

  const splitTopics: string[] = [];
  if (ending === null) splitTopics.push('the ending');
  if (satisfaction === null) splitTopics.push('how satisfying it is');
  if (worthIt === null) {
    splitTopics.push('whether the journey was worth it');
  }

  const sentences: string[] = [];

  if (clauses.length > 0) {
    sentences.push(`Most viewers say ${joinList(clauses, ', and ')}.`);
  }

  if (splitTopics.length > 0) {
    sentences.push(`Viewers are split on ${joinList(splitTopics, ' and ')}.`);
  }

  return sentences.join(' ');
}

/**
 * Pure summary from groupBy rows (one row per answer combination).
 * Exported for tests; production callers use loadEndingVoteSummary.
 */
export function summarizeEndingVotes(
  rows: EndingVoteGroupRow[],
): EndingVoteSummary {
  const endingCounts: Counts<EndingKind> = {
    CLOSED: 0,
    OPEN: 0,
    UNFINISHED: 0,
  };
  const satisfactionCounts: Counts<EndingSatisfaction> = {
    SATISFIED: 0,
    MIXED: 0,
    UNSATISFIED: 0,
  };
  const worthCounts: Counts<JourneyWorth> = { YES: 0, MAYBE: 0, NO: 0 };
  let count = 0;

  for (const row of rows) {
    const votes = row._count._all;
    count += votes;
    endingCounts[row.ending] += votes;
    satisfactionCounts[row.satisfaction] += votes;
    worthCounts[row.worthIt] += votes;
  }

  if (count < ENDING_VOTE_THRESHOLD) {
    return {
      count,
      threshold: ENDING_VOTE_THRESHOLD,
      percentages: null,
      sentence: null,
    };
  }

  const percent = (votes: number): number => Math.round((votes / count) * 100);

  return {
    count,
    threshold: ENDING_VOTE_THRESHOLD,
    percentages: {
      closed: percent(endingCounts.CLOSED),
      open: percent(endingCounts.OPEN),
      unfinished: percent(endingCounts.UNFINISHED),
      satisfied: percent(satisfactionCounts.SATISFIED),
      mixed: percent(satisfactionCounts.MIXED),
      unsatisfied: percent(satisfactionCounts.UNSATISFIED),
      worthYes: percent(worthCounts.YES),
      worthMaybe: percent(worthCounts.MAYBE),
      worthNo: percent(worthCounts.NO),
    },
    sentence: buildSentence(
      dominantLabel(endingCounts, count),
      dominantLabel(satisfactionCounts, count),
      dominantLabel(worthCounts, count),
    ),
  };
}

/**
 * One indexed groupBy (seriesId index) feeds the whole summary; used
 * by the ending-votes endpoints and the series detail payload so both
 * always agree.
 */
export async function loadEndingVoteSummary(
  prisma: PrismaService,
  seriesId: number,
): Promise<EndingVoteSummary> {
  const rows = await prisma.endingVote.groupBy({
    by: ['ending', 'satisfaction', 'worthIt'],
    where: { seriesId },
    _count: { _all: true },
  });

  return summarizeEndingVotes(rows);
}

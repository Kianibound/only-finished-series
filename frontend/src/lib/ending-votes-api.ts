import { apiFetch } from './api-client';

export type EndingKind = 'CLOSED' | 'OPEN' | 'UNFINISHED';
export type EndingSatisfaction = 'SATISFIED' | 'MIXED' | 'UNSATISFIED';
export type EndingWorthIt = 'YES' | 'MAYBE' | 'NO';

export interface EndingVote {
  ending: EndingKind;
  satisfaction: EndingSatisfaction;
  worthIt: EndingWorthIt;
}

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

export interface EndingVotesSummary {
  count: number;
  threshold: number;
  /** Null until the vote count reaches the threshold. */
  percentages: EndingVotePercentages | null;
  sentence: string | null;
}

export interface QualityJourneySeason {
  season: number;
  /** Null = no rated episodes in this season. */
  average: number | null;
  ratedEpisodes: number;
}

export interface QualityJourney {
  sentence: string | null;
  seasons: QualityJourneySeason[];
  ratedEpisodes: number;
  totalEpisodes: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function nullableSentence(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

const PERCENTAGE_KEYS = [
  'closed',
  'open',
  'unfinished',
  'satisfied',
  'mixed',
  'unsatisfied',
  'worthYes',
  'worthMaybe',
  'worthNo',
] as const;

/**
 * Normalize the ending-votes block at the API boundary. Payloads from
 * an older backend (or a stale cached snapshot) may omit the field
 * entirely — that becomes null and the UI renders nothing for it,
 * never a crash (stale-data lesson).
 */
export function normalizeEndingVotes(
  value: unknown,
): EndingVotesSummary | null {
  if (!isRecord(value)) {
    return null;
  }

  const count = finiteNumber(value.count);
  if (count === null) {
    return null;
  }

  let percentages: EndingVotePercentages | null = null;
  if (isRecord(value.percentages)) {
    const parsed = {} as Record<(typeof PERCENTAGE_KEYS)[number], number>;
    let complete = true;
    for (const key of PERCENTAGE_KEYS) {
      const entry = finiteNumber(value.percentages[key]);
      if (entry === null) {
        complete = false;
        break;
      }
      parsed[key] = entry;
    }
    if (complete) {
      percentages = parsed;
    }
  }

  return {
    count,
    threshold: finiteNumber(value.threshold) ?? 10,
    percentages,
    sentence: nullableSentence(value.sentence),
  };
}

/** Same stale-payload guard for the quality-journey block. */
export function normalizeQualityJourney(value: unknown): QualityJourney | null {
  if (!isRecord(value) || !Array.isArray(value.seasons)) {
    return null;
  }

  const seasons: QualityJourneySeason[] = [];
  for (const entry of value.seasons) {
    if (!isRecord(entry)) {
      continue;
    }
    const season = finiteNumber(entry.season);
    if (season === null) {
      continue;
    }
    seasons.push({
      season,
      average: finiteNumber(entry.average),
      ratedEpisodes: finiteNumber(entry.ratedEpisodes) ?? 0,
    });
  }

  if (seasons.length === 0) {
    return null;
  }

  return {
    sentence: nullableSentence(value.sentence),
    seasons,
    ratedEpisodes: finiteNumber(value.ratedEpisodes) ?? 0,
    totalEpisodes: finiteNumber(value.totalEpisodes) ?? 0,
  };
}

export async function fetchEndingVoteSummary(
  tmdbId: number,
): Promise<EndingVotesSummary | null> {
  const response = await apiFetch<unknown>(`/series/${tmdbId}/ending-votes`);
  return normalizeEndingVotes(response);
}

/**
 * Fired after a vote save succeeds, wherever the form lives (detail
 * strip or the after-watched modal). The strip listens and updates
 * its summary in place — before this, voting from the modal left
 * the strip showing the stale count from the hour-cached detail
 * payload ("nobody voted yet" right after voting).
 */
export const ENDING_VOTE_SAVED_EVENT = 'ending-vote-saved';

export interface EndingVoteSavedDetail {
  tmdbId: number;
  summary: EndingVotesSummary | null;
  vote: EndingVote;
}

export async function fetchMyEndingVote(
  tmdbId: number,
): Promise<EndingVote | null> {
  const response = await apiFetch<{ vote: EndingVote | null }>(
    `/series/${tmdbId}/ending-votes/me`,
  );
  return response.vote ?? null;
}

export async function saveEndingVote(
  tmdbId: number,
  vote: EndingVote,
): Promise<EndingVotesSummary | null> {
  const response = await apiFetch<unknown>(`/series/${tmdbId}/ending-votes`, {
    method: 'PUT',
    body: JSON.stringify(vote),
  });
  const summary = normalizeEndingVotes(response);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<EndingVoteSavedDetail>(ENDING_VOTE_SAVED_EVENT, {
        detail: { tmdbId, summary, vote },
      }),
    );
  }
  return summary;
}

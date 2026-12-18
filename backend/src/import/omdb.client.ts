import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { OmdbResponse, OmdbTiebreaker } from './omdb.types';

const OMDB_BASE_URL = 'https://www.omdbapi.com/';
const REQUEST_TIMEOUT_MS = 15_000;
/**
 * OMDb is only review-list metadata, never a verification vote, so it gets
 * a hard daily budget well under the free tier's 1,000/day: once the
 * budget is spent, lookups are skipped instead of burning quota that a
 * later run might need. Override with OMDB_DAILY_BUDGET (0 = never call
 * OMDb). The counter persists in data/omdb-budget.json (gitignored) so
 * separate script runs on the same day share it; OMDB_BUDGET_PATH
 * overrides the location.
 */
const DEFAULT_OMDB_DAILY_BUDGET = 900;

interface OmdbBudgetState {
  date: string;
  count: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseResponse(data: unknown): OmdbResponse | null {
  if (!isRecord(data)) {
    return null;
  }

  if (data.Response !== 'True' && data.Response !== 'False') {
    return null;
  }

  return {
    Response: data.Response,
    ...(typeof data.Title === 'string' ? { Title: data.Title } : {}),
    ...(typeof data.Year === 'string' ? { Year: data.Year } : {}),
    ...(typeof data.totalSeasons === 'string'
      ? { totalSeasons: data.totalSeasons }
      : {}),
    ...(typeof data.Error === 'string' ? { Error: data.Error } : {}),
  };
}

function parseSeasonCount(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const count = Number(value);
  return Number.isInteger(count) && count > 0 ? count : null;
}

function parseEndYear(value: string | undefined): number | null {
  if (!value) {
    return null;
  }

  const match = /^(\d{4})\s*[–-]\s*(\d{4})$/.exec(value.trim());
  return match ? Number(match[2]) : null;
}

export interface OmdbEndYearLookup {
  configured: boolean;
  found: boolean;
  endYear: number | null;
}

@Injectable()
export class OmdbClient {
  private readonly logger = new Logger(OmdbClient.name);
  private readonly apiKey: string | null;
  private readonly dailyBudget: number;
  private readonly budgetPath: string;
  private budgetWarned = false;

  constructor(configService: ConfigService) {
    this.apiKey = configService.get<string>('OMDB_API_KEY')?.trim() || null;

    const configuredBudget = Number(
      configService.get<string>('OMDB_DAILY_BUDGET'),
    );
    this.dailyBudget =
      Number.isFinite(configuredBudget) && configuredBudget >= 0
        ? Math.floor(configuredBudget)
        : DEFAULT_OMDB_DAILY_BUDGET;
    this.budgetPath =
      configService.get<string>('OMDB_BUDGET_PATH')?.trim() ||
      join(process.cwd(), 'data', 'omdb-budget.json');
  }

  /**
   * Reserve one OMDb call against today's budget. Returns false when the
   * budget is exhausted — the caller then skips OMDb entirely.
   */
  private tryReserveBudget(): boolean {
    const today = new Date().toISOString().slice(0, 10);
    let state: OmdbBudgetState = { date: today, count: 0 };

    try {
      const parsed = JSON.parse(
        readFileSync(this.budgetPath, 'utf8'),
      ) as Partial<OmdbBudgetState>;

      if (parsed.date === today && typeof parsed.count === 'number') {
        state = { date: today, count: parsed.count };
      }
    } catch {
      // Missing/corrupt counter starts fresh for today.
    }

    if (state.count >= this.dailyBudget) {
      if (!this.budgetWarned) {
        this.budgetWarned = true;
        this.logger.warn(
          `OMDb daily budget exhausted (${state.count}/${this.dailyBudget}) ` +
            '— skipping OMDb lookups for the rest of today',
        );
      }

      return false;
    }

    try {
      mkdirSync(dirname(this.budgetPath), { recursive: true });
      writeFileSync(
        this.budgetPath,
        `${JSON.stringify({ date: today, count: state.count + 1 })}\n`,
        'utf8',
      );
    } catch {
      // A counter that cannot persist must not block the lookup itself;
      // worst case the budget is per-process for this run.
    }

    return true;
  }

  get isConfigured(): boolean {
    return this.apiKey !== null;
  }

  async lookupByImdbId(imdbId: string): Promise<OmdbEndYearLookup> {
    if (!this.apiKey) {
      return { configured: false, found: false, endYear: null };
    }

    if (!this.tryReserveBudget()) {
      return { configured: true, found: false, endYear: null };
    }

    const params = new URLSearchParams({
      apikey: this.apiKey,
      i: imdbId,
      type: 'series',
    });

    try {
      const response = await fetch(`${OMDB_BASE_URL}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        return { configured: true, found: false, endYear: null };
      }

      const data: unknown = await response.json();
      const parsed = parseResponse(data);

      if (!parsed || parsed.Response !== 'True') {
        return { configured: true, found: false, endYear: null };
      }

      return {
        configured: true,
        found: true,
        endYear: parseEndYear(parsed.Year),
      };
    } catch {
      return { configured: true, found: false, endYear: null };
    }
  }

  async lookup(title: string): Promise<OmdbTiebreaker> {
    if (!this.apiKey) {
      return {
        configured: false,
        found: false,
        title: null,
        year: null,
        totalSeasons: null,
        error: null,
      };
    }

    if (!this.tryReserveBudget()) {
      return {
        configured: true,
        found: false,
        title: null,
        year: null,
        totalSeasons: null,
        error: 'OMDb daily budget exhausted',
      };
    }

    const params = new URLSearchParams({
      apikey: this.apiKey,
      t: title,
      type: 'series',
    });

    try {
      const response = await fetch(`${OMDB_BASE_URL}?${params.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      if (!response.ok) {
        return {
          configured: true,
          found: false,
          title: null,
          year: null,
          totalSeasons: null,
          error: `HTTP ${response.status}`,
        };
      }

      const data: unknown = await response.json();
      const parsed = parseResponse(data);

      if (!parsed) {
        return {
          configured: true,
          found: false,
          title: null,
          year: null,
          totalSeasons: null,
          error: 'invalid response',
        };
      }

      if (parsed.Response !== 'True') {
        return {
          configured: true,
          found: false,
          title: null,
          year: null,
          totalSeasons: null,
          error: parsed.Error ?? 'not found',
        };
      }

      return {
        configured: true,
        found: true,
        title: parsed.Title ?? null,
        year: parsed.Year ?? null,
        totalSeasons: parseSeasonCount(parsed.totalSeasons),
        error: null,
      };
    } catch {
      return {
        configured: true,
        found: false,
        title: null,
        year: null,
        totalSeasons: null,
        error: 'request failed',
      };
    }
  }
}

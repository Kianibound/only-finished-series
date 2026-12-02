import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { OmdbResponse, OmdbTiebreaker } from './omdb.types';

const OMDB_BASE_URL = 'https://www.omdbapi.com/';
const REQUEST_TIMEOUT_MS = 15_000;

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
  private readonly apiKey: string | null;

  constructor(configService: ConfigService) {
    this.apiKey = configService.get<string>('OMDB_API_KEY')?.trim() || null;
  }

  get isConfigured(): boolean {
    return this.apiKey !== null;
  }

  async lookupByImdbId(imdbId: string): Promise<OmdbEndYearLookup> {
    if (!this.apiKey) {
      return { configured: false, found: false, endYear: null };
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

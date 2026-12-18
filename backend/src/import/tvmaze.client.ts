import { Injectable, Logger } from '@nestjs/common';
import type {
  TvmazeEpisode,
  TvmazeSearchResult,
  TvmazeShowResponse,
  TvmazeVerificationData,
} from './tvmaze.types';

const TVMAZE_BASE_URL = 'https://api.tvmaze.com';
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 15_000;
const MIN_REQUEST_INTERVAL_MS = 500;
const RETRY_DELAY_MS = 1_000;
/** Cap on honoring Retry-After, same rationale as the TMDB client: an
 * uncapped value would park verification (and pause) for minutes. */
const MAX_RETRY_AFTER_MS = 10_000;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function parseYear(value: string | null | undefined): number | null {
  if (!value) {
    return null;
  }

  const year = Number(value.slice(0, 4));
  return Number.isInteger(year) && year > 0 ? year : null;
}

function normalizeName(value: string): string {
  return value.trim().toLowerCase();
}

function chooseShow(
  shows: TvmazeShowResponse[],
  title: string,
  firstAirYear: number | null,
): TvmazeShowResponse | null {
  const exactName = shows.filter(
    (show) => normalizeName(show.name) === normalizeName(title),
  );
  const pool = exactName.length > 0 ? exactName : shows;

  if (firstAirYear !== null) {
    const exactYear = pool.find(
      (show) => parseYear(show.premiered) === firstAirYear,
    );

    if (exactYear) {
      return exactYear;
    }
  }

  return pool[0] ?? null;
}

@Injectable()
export class TvmazeClient {
  private readonly logger = new Logger(TvmazeClient.name);
  private lastRequestAt = 0;

  async lookupByExternalId(ids: {
    tvdbId?: string | null;
    imdbId?: string | null;
  }): Promise<TvmazeVerificationData | null> {
    const tvdbId = ids.tvdbId?.trim();
    const imdbId = ids.imdbId?.trim();

    if (tvdbId) {
      const show = await this.lookupShow(
        new URLSearchParams({ thetvdb: tvdbId }),
      );

      if (show) {
        return this.toVerificationData(show);
      }
    }

    if (imdbId) {
      const show = await this.lookupShow(new URLSearchParams({ imdb: imdbId }));

      if (show) {
        return this.toVerificationData(show);
      }
    }

    return null;
  }

  async lookupByTitle(
    title: string,
    firstAirYear: number | null,
  ): Promise<TvmazeVerificationData | null> {
    const searchResults =
      (await this.request<TvmazeSearchResult[]>(
        '/search/shows',
        new URLSearchParams({ q: title }),
        true,
      )) ?? [];

    const selected = chooseShow(
      searchResults.map((result) => result.show),
      title,
      firstAirYear,
    );

    if (!selected) {
      return null;
    }

    const show = await this.request<TvmazeShowResponse>(
      `/shows/${selected.id}`,
      new URLSearchParams(),
      true,
    );

    if (!show) {
      return null;
    }

    return this.toVerificationData(show);
  }

  private async lookupShow(
    params: URLSearchParams,
  ): Promise<TvmazeShowResponse | null> {
    // A 404 comes back as null (no such show); 403/429/network errors
    // throw so the caller can tell a transient failure from "not found"
    // instead of recording a bogus review entry.
    return this.request<TvmazeShowResponse>('/lookup/shows', params, true);
  }

  private async toVerificationData(
    show: TvmazeShowResponse,
  ): Promise<TvmazeVerificationData> {
    const params = new URLSearchParams();
    params.append('embed[]', 'episodes');
    const detailed =
      show._embedded?.episodes !== undefined
        ? show
        : ((await this.request<TvmazeShowResponse>(
            `/shows/${show.id}`,
            params,
            true,
          )) ?? show);

    const episodes =
      detailed._embedded?.episodes ??
      (await this.request<TvmazeEpisode[]>(
        `/shows/${detailed.id}/episodes`,
        new URLSearchParams(),
        true,
      )) ??
      [];

    const regularEpisodes = episodes.filter((episode) => episode.season > 0);
    const seasons = new Set(regularEpisodes.map((episode) => episode.season));

    return {
      id: detailed.id,
      name: detailed.name,
      status: detailed.status,
      seasonCount: seasons.size,
      episodeCount: regularEpisodes.length,
      firstAirYear: parseYear(detailed.premiered),
    };
  }

  private async request<T>(
    path: string,
    params: URLSearchParams,
    allowNotFound = false,
  ): Promise<T | null> {
    await this.throttle();

    const url = new URL(`${TVMAZE_BASE_URL}${path}`);
    url.search = params.toString();

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: Response;

      try {
        response = await fetch(url, {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS) {
          throw new Error(`TVmaze request failed for ${path}`, {
            cause: error,
          });
        }

        this.logger.warn(
          `TVmaze request error on ${path}; retrying (attempt ${attempt})`,
        );
        await delay(RETRY_DELAY_MS * attempt);
        continue;
      }

      if (response.status === 404 && allowNotFound) {
        return null;
      }

      if (response.ok) {
        const data: unknown = await response.json();
        return data as T;
      }

      const retryable = response.status === 429 || response.status >= 500;

      if (retryable && attempt < MAX_ATTEMPTS) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const waitMs =
          Number.isFinite(retryAfter) && retryAfter > 0
            ? Math.min(retryAfter * 1000, MAX_RETRY_AFTER_MS)
            : RETRY_DELAY_MS * attempt;

        this.logger.warn(
          `TVmaze ${response.status} on ${path}; retrying in ${waitMs}ms`,
        );
        await delay(waitMs);
        continue;
      }

      throw new Error(
        `TVmaze request failed for ${path}: ${response.status} ${response.statusText}`,
      );
    }

    throw new Error(`TVmaze request failed for ${path}`);
  }

  private async throttle(): Promise<void> {
    const waitMs = this.lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now();

    if (waitMs > 0) {
      await delay(waitMs);
    }

    this.lastRequestAt = Date.now();
  }
}

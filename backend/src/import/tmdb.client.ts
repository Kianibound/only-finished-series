import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  GOOD_RATED_MIN_VOTE_AVERAGE,
  GOOD_RATED_MIN_VOTE_COUNT,
} from './good-rated-import';
import type {
  TmdbCreditsResponse,
  TmdbDiscoverItem,
  TmdbDiscoverResponse,
  TmdbSearchResponse,
  TmdbSeriesDetailsWithCredits,
  TmdbTvDetails,
  TmdbVideosResponse,
} from './tmdb.types';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const PAGE_SIZE = 20;
const MAX_ATTEMPTS = 3;
const REQUEST_TIMEOUT_MS = 20_000;
const RETRY_DELAY_MS = 1_000;
const MAX_DISCOVER_PAGES = 500;
const DISCOVER_PAGE_DELAY_MS = 250;
/**
 * Global pacing for every TMDB request (discover pages, details, credits,
 * videos, search): request *starts* are spaced at least this far apart and
 * at most MAX_CONCURRENT_REQUESTS run at once, so a detail batch can no
 * longer burst 15 simultaneous requests. Override the interval with
 * TMDB_MIN_REQUEST_INTERVAL_MS (0 disables pacing, e.g. in tests).
 */
const DEFAULT_MIN_REQUEST_INTERVAL_MS = 250;
const MAX_CONCURRENT_REQUESTS = 4;
/**
 * Cap on honoring a server Retry-After. An uncapped value (a proxy or a
 * bad day at TMDB can ask for minutes/hours) would park the whole run
 * with no progress and no way to pause; past this cap we retry anyway
 * and let the normal 429 stop-error + checkpoint policy take over.
 */
const MAX_RETRY_AFTER_MS = 10_000;

/**
 * TMDB answered 403. Retrying immediately only makes it worse, so callers
 * stop the run cleanly and checkpoint the remaining candidates instead.
 */
export class TmdbForbiddenError extends Error {
  readonly status = 403;

  constructor(path: string) {
    super(
      `TMDB request failed for ${path}: 403 Forbidden — stopping the run; ` +
        'remaining candidates are checkpointed for --resume',
    );
    this.name = 'TmdbForbiddenError';
  }
}

/** TMDB kept answering 429 through every retry; same clean-stop policy. */
export class TmdbRateLimitError extends Error {
  readonly status = 429;

  constructor(path: string) {
    super(
      `TMDB request failed for ${path}: 429 Too Many Requests after ` +
        `${MAX_ATTEMPTS} attempts — stopping the run; remaining ` +
        'candidates are checkpointed for --resume',
    );
    this.name = 'TmdbRateLimitError';
  }
}

export function isTmdbStopError(
  error: unknown,
): error is TmdbForbiddenError | TmdbRateLimitError {
  return (
    error instanceof TmdbForbiddenError || error instanceof TmdbRateLimitError
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

@Injectable()
export class TmdbClient {
  private readonly logger = new Logger(TmdbClient.name);
  private readonly apiKey: string;
  private readonly useBearerToken: boolean;
  private readonly minRequestIntervalMs: number;
  /** Serializes request starts so they stay minRequestIntervalMs apart. */
  private requestStartQueue: Promise<void> = Promise.resolve();
  private lastRequestStartedAt = 0;
  private inFlight = 0;
  private readonly inFlightWaiters: Array<() => void> = [];

  constructor(configService: ConfigService) {
    const apiKey = configService.get<string>('TMDB_API_KEY')?.trim();

    if (!apiKey) {
      throw new Error('TMDB_API_KEY is not set');
    }

    this.apiKey = apiKey;
    this.useBearerToken = apiKey.length > 40 && apiKey.includes('.');

    const configuredInterval = Number(
      configService.get<string>('TMDB_MIN_REQUEST_INTERVAL_MS'),
    );
    this.minRequestIntervalMs =
      Number.isFinite(configuredInterval) && configuredInterval >= 0
        ? configuredInterval
        : DEFAULT_MIN_REQUEST_INTERVAL_MS;
  }

  async fetchEndedSeries(limit: number): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      limit,
      {
        with_status: 3,
        sort_by: 'popularity.desc',
      },
      'popularity',
    );
  }

  async fetchEndedSeriesByRating(limit: number): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      limit,
      {
        with_status: 3,
        sort_by: 'vote_average.desc',
        'vote_count.gte': 500,
      },
      'rating',
    );
  }

  async fetchCanceledSeries(limit: number): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      limit,
      {
        with_status: 4,
        sort_by: 'popularity.desc',
      },
      'canceled-popularity',
    );
  }

  async fetchCanceledSeriesByRating(
    limit: number,
  ): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      limit,
      {
        with_status: 4,
        sort_by: 'vote_average.desc',
        'vote_count.gte': 500,
      },
      'canceled-rating',
    );
  }

  /**
   * Good finished series for one status (3 = Ended, 4 = Canceled):
   * a threshold sweep, not a top-N list — every series at/above the
   * rating/vote bars in good-rated-import.ts, most-voted first so a
   * per-run cap checks famous series before the long tail. Pages
   * through the whole result set up to TMDB's 500-page discover cap
   * (10,000 items per status); fetchDiscover warns loudly if TMDB
   * reports more pages than that instead of truncating silently.
   */
  async fetchGoodFinishedSeries(
    status: 3 | 4,
    onPage?: (items: TmdbDiscoverItem[]) => void,
  ): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      MAX_DISCOVER_PAGES * PAGE_SIZE,
      {
        with_status: status,
        sort_by: 'vote_count.desc',
        'vote_average.gte': GOOD_RATED_MIN_VOTE_AVERAGE,
        'vote_count.gte': GOOD_RATED_MIN_VOTE_COUNT,
      },
      status === 3 ? 'good-ended' : 'good-canceled',
      onPage,
    );
  }

  /**
   * Recently ended series: discover with_status 3 plus `air_date.gte`.
   * TMDB's `air_date.gte` looks at ALL episode air dates (unlike
   * `first_air_date.gte`, which is the premiere date), so combined with
   * with_status it matches shows whose finale aired on/after `since`.
   */
  async fetchRecentlyEndedSeries(
    since: string,
    until: string,
    limit: number,
    onPage?: (items: TmdbDiscoverItem[]) => void,
  ): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      limit,
      {
        with_status: 3,
        'air_date.gte': since,
        'air_date.lte': until,
        sort_by: 'popularity.desc',
      },
      'recently-ended',
      onPage,
    );
  }

  /**
   * Recently canceled series: same air-date window as
   * `fetchRecentlyEndedSeries`, but with_status 4.
   */
  async fetchRecentlyCanceledSeries(
    since: string,
    until: string,
    limit: number,
    onPage?: (items: TmdbDiscoverItem[]) => void,
  ): Promise<TmdbDiscoverItem[]> {
    return this.fetchDiscover(
      limit,
      {
        with_status: 4,
        'air_date.gte': since,
        'air_date.lte': until,
        sort_by: 'popularity.desc',
      },
      'recently-canceled',
      onPage,
    );
  }

  /**
   * Full coverage discover for one network + status (ticket 76). Unlike the
   * capped `fetchEndedSeries`/`fetchCanceledSeries` helpers, this pages through
   * every TMDB result (up to TMDB's 500-page discover cap) with a small
   * inter-page delay so a long coverage run stays under rate limits.
   */
  async fetchSeriesByNetwork(
    networkTmdbId: number,
    status: 3 | 4,
  ): Promise<TmdbDiscoverItem[]> {
    const results: TmdbDiscoverItem[] = [];
    const seen = new Set<number>();
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages && page <= MAX_DISCOVER_PAGES) {
      const response = await this.request<TmdbDiscoverResponse>(
        '/discover/tv',
        {
          with_networks: networkTmdbId,
          with_status: status,
          sort_by: 'popularity.desc',
          language: 'en-US',
          page,
        },
      );

      totalPages = Math.min(response.total_pages, MAX_DISCOVER_PAGES);

      for (const item of response.results) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          results.push(item);
        }
      }

      if (response.results.length === 0) {
        break;
      }

      page += 1;

      if (page <= totalPages) {
        await delay(DISCOVER_PAGE_DELAY_MS);
      }
    }

    this.logger.log(
      `Fetched ${results.length} TMDB series for network ${networkTmdbId} ` +
        `status ${status} (${Math.min(page - 1, totalPages)} pages)`,
    );

    return results;
  }

  /**
   * TMDB does not label the numeric `with_status` values in its docs. Probe
   * value 4 and assert every sampled result's detail status is `Canceled`
   * before any canceled import trusts it.
   */
  async verifyCanceledStatusValue(): Promise<{
    ok: boolean;
    checked: number;
    statuses: string[];
  }> {
    const page = await this.request<TmdbDiscoverResponse>('/discover/tv', {
      with_status: 4,
      sort_by: 'popularity.desc',
      language: 'en-US',
      page: 1,
    });
    const sample = page.results.slice(0, 5);
    const details = await Promise.all(
      sample.map((item) => this.fetchSeriesDetails(item.id)),
    );
    const statuses = details.map((detail) => detail.status);

    return {
      ok:
        statuses.length > 0 &&
        statuses.every((status) => status === 'Canceled'),
      checked: statuses.length,
      statuses,
    };
  }

  private async fetchDiscover(
    limit: number,
    filters: Record<string, string | number>,
    orderLabel: string,
    onPage?: (items: TmdbDiscoverItem[]) => void,
  ): Promise<TmdbDiscoverItem[]> {
    const results: TmdbDiscoverItem[] = [];
    const seen = new Set<number>();
    let page = 1;
    let totalPages = 1;

    while (
      results.length < limit &&
      page <= totalPages &&
      page <= MAX_DISCOVER_PAGES
    ) {
      const response = await this.request<TmdbDiscoverResponse>(
        '/discover/tv',
        {
          ...filters,
          language: 'en-US',
          page,
        },
      );

      totalPages = response.total_pages;

      for (const item of response.results) {
        if (!seen.has(item.id)) {
          seen.add(item.id);
          results.push(item);
        }
      }

      // Per-page progress for the admin modal (a 1000-item discover is
      // 50 paced pages). The callback may throw to abort paging (the
      // import pause signal); that propagates to the caller untouched.
      onPage?.(response.results);

      if (response.results.length === 0) {
        break;
      }

      page += 1;

      if (
        results.length < limit &&
        page <= totalPages &&
        page <= MAX_DISCOVER_PAGES
      ) {
        await delay(DISCOVER_PAGE_DELAY_MS);
      }
    }

    if (totalPages > MAX_DISCOVER_PAGES) {
      this.logger.warn(
        `TMDB discover (${orderLabel}) reports ${totalPages} pages, ` +
          `past TMDB's ${MAX_DISCOVER_PAGES}-page cap — results beyond ` +
          'the cap were not returned (most-voted/popular first, so ' +
          'the missing tail is the least-voted part)',
      );
    }

    if (results.length >= limit && page <= totalPages) {
      this.logger.warn(
        `TMDB discover (${orderLabel}) hit the ${limit}-item cap with ` +
          'more pages available — less popular series beyond the cap ' +
          'were not returned',
      );
    }

    this.logger.log(
      `Fetched ${Math.min(results.length, limit)} TMDB ended series by ` +
        `${orderLabel} (${Math.ceil(limit / PAGE_SIZE)} page target)`,
    );

    return results.slice(0, limit);
  }

  async fetchSeriesDetails(tmdbId: number): Promise<TmdbTvDetails> {
    return this.request<TmdbTvDetails>(`/tv/${tmdbId}`, {
      language: 'en-US',
      append_to_response: 'external_ids',
    });
  }

  async fetchSeriesCredits(tmdbId: number): Promise<TmdbCreditsResponse> {
    return this.request<TmdbCreditsResponse>(`/tv/${tmdbId}/credits`, {
      language: 'en-US',
    });
  }

  async fetchSeriesVideos(tmdbId: number): Promise<TmdbVideosResponse> {
    return this.request<TmdbVideosResponse>(`/tv/${tmdbId}/videos`, {
      language: 'en-US',
    });
  }

  async fetchSeriesDetailsWithCredits(
    tmdbId: number,
  ): Promise<TmdbSeriesDetailsWithCredits> {
    const [details, credits, videos] = await Promise.all([
      this.fetchSeriesDetails(tmdbId),
      this.fetchSeriesCredits(tmdbId),
      this.fetchSeriesVideos(tmdbId),
    ]);

    return { ...details, credits, videos };
  }

  async searchSeriesByTitle(title: string): Promise<number | null> {
    const response = await this.request<TmdbSearchResponse>('/search/tv', {
      query: title,
      language: 'en-US',
      page: 1,
    });

    return response.results?.[0]?.id ?? null;
  }

  /**
   * Wait for a request slot: starts are spaced by minRequestIntervalMs and
   * at most MAX_CONCURRENT_REQUESTS requests are in flight. Returns the
   * release function for the concurrency slot.
   */
  private async acquireRequestSlot(): Promise<() => void> {
    let releaseStart!: () => void;
    const startTurn = new Promise<void>((resolve) => {
      releaseStart = resolve;
    });
    const previous = this.requestStartQueue;
    this.requestStartQueue = previous.then(() => startTurn);
    await previous;

    try {
      const waitMs =
        this.lastRequestStartedAt + this.minRequestIntervalMs - Date.now();

      if (waitMs > 0) {
        await delay(waitMs);
      }

      this.lastRequestStartedAt = Date.now();
    } finally {
      releaseStart();
    }

    if (
      this.inFlight >= MAX_CONCURRENT_REQUESTS ||
      this.inFlightWaiters.length > 0
    ) {
      await new Promise<void>((resolve) => {
        this.inFlightWaiters.push(resolve);
      });
    }

    this.inFlight += 1;
    let released = false;

    return () => {
      if (released) {
        return;
      }

      released = true;
      this.inFlight -= 1;
      this.inFlightWaiters.shift()?.();
    };
  }

  private async request<T>(
    path: string,
    params: Record<string, string | number>,
  ): Promise<T> {
    const releaseSlot = await this.acquireRequestSlot();

    try {
      return await this.requestWithRetries<T>(path, params);
    } finally {
      releaseSlot();
    }
  }

  private async requestWithRetries<T>(
    path: string,
    params: Record<string, string | number>,
  ): Promise<T> {
    const url = this.buildUrl(path, params);

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      let response: Response;

      try {
        response = await fetch(url, {
          headers: this.requestHeaders(),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS) {
          throw new Error(
            `TMDB request failed for ${path}: ${
              error instanceof Error ? error.message : 'network error'
            }`,
            { cause: error },
          );
        }

        this.logger.warn(
          `TMDB request error on ${path}; retrying (attempt ${attempt})`,
        );
        await delay(RETRY_DELAY_MS * attempt);
        continue;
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
          `TMDB ${response.status} on ${path}; retrying in ${waitMs}ms`,
        );
        await delay(waitMs);
        continue;
      }

      if (response.status === 403) {
        throw new TmdbForbiddenError(path);
      }

      if (response.status === 429) {
        throw new TmdbRateLimitError(path);
      }

      throw new Error(
        `TMDB request failed for ${path}: ${response.status} ${response.statusText}`,
      );
    }

    throw new Error(`TMDB request failed for ${path}`);
  }

  private buildUrl(path: string, params: Record<string, string | number>): URL {
    const url = new URL(`${TMDB_BASE_URL}${path}`);

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }

    if (!this.useBearerToken) {
      url.searchParams.set('api_key', this.apiKey);
    }

    return url;
  }

  private requestHeaders(): Record<string, string> {
    if (this.useBearerToken) {
      return {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
      };
    }

    return { Accept: 'application/json' };
  }
}

import {
  ConflictException,
  Injectable,
  Logger,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ImportService } from './import.service';
import type {
  ImportPhase,
  ImportProgressSnapshot,
  ImportSummary,
  WeeklyCheckSummary,
} from './import.types';

/**
 * Admin Import modal job runner.
 *
 * One job at a time, in memory, mirrored to a JSON file under
 * backend/data/ (gitignored) so a page reload — or a server restart —
 * still shows the last job's summary. A job persisted as `running` when
 * the process starts again was interrupted by that restart: it is
 * marked `stopped` (its unfinished ids are in the import checkpoint,
 * so Resume can continue it).
 *
 * Job kinds:
 * - `weekly`: the normal 14-day newly-finished check.
 * - `deeper`: a bounded deeper search — the same weekly pipeline over
 *   one 180-day finale window, rotating backwards through history
 *   (first run: last 6 months, next run: the 6 months before that,
 *   down to 1950, then wrapping to today; cursor in the checkpoint
 *   file). Discovery chunks windows into 31-day sub-windows
 *   (per-chunk discover cap) and known ids are skipped before any
 *   detail fetch, so old missed finales are eventually covered
 *   without one huge full-history run. See import.service.
 * - `resume`: process exactly the checkpoint's remaining ids.
 * - `good`: the good-finished sweep (import:good) — every Ended and
 *   Canceled series rated 7+ with 100+ TMDB votes, most-voted first.
 * - `good-dry-run`: the same sweep as a preview — reports found /
 *   already known / new / would-check / deferred and imports and
 *   writes nothing (no checkpoint either).
 *
 * `good` and the CLI share one checkpoint file, so a panel run's
 * deferred backlog is continued by the panel Resume (or the CLI
 * --resume), and vice versa. One job at a time in the panel; do not
 * run the CLI importer while a panel job is running.
 *
 * Every admin job checks at most MAX_CANDIDATES_PER_RUN new candidates.
 * A deeper search can find well over a thousand; the remainder is
 * checkpointed (not dropped) and Resume / the next deeper run works
 * through the backlog most-popular-first. Pause is cooperative: the
 * pipeline stops at the next safe point (between discover pages,
 * detail batches, or series), checkpoints every unfinished id, and
 * the job lands in `paused` — closeable, and resumable after a server
 * restart from the persisted job state + checkpoint.
 *
 * Set IMPORT_JOB_STATE_PATH to override the state file, or to `off` to
 * keep state in memory only (same convention as the checkpoint path).
 */

export type ImportJobKind =
  'weekly' | 'deeper' | 'resume' | 'good' | 'good-dry-run';
export type ImportJobStatus = 'running' | 'done' | 'stopped' | 'paused';
export type ImportJobStep = 'finding' | 'checking' | 'adding';

export const WEEKLY_JOB_DAYS = 14;
export const DEEPER_JOB_DAYS = 180;
/** New candidates checked per admin run; the rest stays checkpointed. */
export const MAX_CANDIDATES_PER_RUN = 300;

export interface ImportJobState {
  id: string;
  kind: ImportJobKind;
  status: ImportJobStatus;
  phase: ImportPhase;
  /** Last active stepper step, kept when phase becomes done/stopped. */
  step: ImportJobStep;
  found: number;
  alreadyKnown: number;
  /** New candidates found (found minus already known, exact at end). */
  newCandidates: number;
  checked: number;
  totalToCheck: number;
  /** Detail fetches settled so far (moves during early checking). */
  fetched: number;
  /** Candidates past the per-run cap, saved for later runs. */
  deferred: number;
  /** Pause requested; job is stopping at the next safe point. */
  pauseRequested: boolean;
  added: number;
  review: number;
  failed: number;
  /** Failed this run and saved for a later Resume retry. */
  retryQueued: number;
  /** Gave up after repeated failures; later imports skip them. */
  retryDropped: number;
  remaining: number;
  /** Finale window covered, e.g. '2026-07-05 to 2027-01-01' (deeper). */
  windowLabel: string | null;
  stoppedReason: string | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface ImportCheckpointInfo {
  exists: boolean;
  remaining: number;
  context: string | null;
  updatedAt: string | null;
}

export interface ImportJobStatusResponse {
  job: ImportJobState | null;
  checkpoint: ImportCheckpointInfo;
}

const PERSIST_THROTTLE_MS = 1000;

function isJobState(value: unknown): value is ImportJobState {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const job = value as Partial<ImportJobState>;
  return (
    typeof job.id === 'string' &&
    (job.kind === 'weekly' ||
      job.kind === 'deeper' ||
      job.kind === 'resume' ||
      job.kind === 'good' ||
      job.kind === 'good-dry-run') &&
    (job.status === 'running' ||
      job.status === 'done' ||
      job.status === 'stopped' ||
      job.status === 'paused') &&
    typeof job.startedAt === 'string'
  );
}

@Injectable()
export class ImportJobService implements OnModuleInit {
  private readonly logger = new Logger(ImportJobService.name);
  private readonly statePath: string | null;
  private job: ImportJobState | null = null;
  private loadPromise: Promise<void> | null = null;
  private runPromise: Promise<void> | null = null;
  private pauseRequested = false;
  private writeChain: Promise<void> = Promise.resolve();
  private lastPersistAt = 0;

  constructor(
    private readonly importService: ImportService,
    configService: ConfigService,
  ) {
    const configured = configService
      .get<string>('IMPORT_JOB_STATE_PATH')
      ?.trim();
    this.statePath =
      configured === 'off'
        ? null
        : configured || join(process.cwd(), 'data', 'import-job.json');
  }

  onModuleInit(): void {
    // Load (and mark an interrupted job stopped) at boot, not only on
    // the first status request.
    void this.ensureLoaded();
  }

  async getStatus(): Promise<ImportJobStatusResponse> {
    await this.ensureLoaded();
    const checkpoint = await this.importService.getCheckpointInfo();

    return { job: this.job ? { ...this.job } : null, checkpoint };
  }

  async start(kind: ImportJobKind): Promise<ImportJobStatusResponse> {
    await this.ensureLoaded();

    if (this.job?.status === 'running') {
      throw new ConflictException(
        'An import is already running. Wait for it to finish before starting another.',
      );
    }

    if (kind === 'resume') {
      const checkpoint = await this.importService.getCheckpointInfo();

      if (!checkpoint.exists) {
        throw new ConflictException(
          'There is nothing to resume — no saved checkpoint remains.',
        );
      }
    }

    const job: ImportJobState = {
      id: randomUUID(),
      kind,
      status: 'running',
      phase: 'finding',
      step: 'finding',
      found: 0,
      alreadyKnown: 0,
      newCandidates: 0,
      checked: 0,
      totalToCheck: 0,
      fetched: 0,
      deferred: 0,
      pauseRequested: false,
      added: 0,
      review: 0,
      failed: 0,
      retryQueued: 0,
      retryDropped: 0,
      remaining: 0,
      windowLabel: null,
      stoppedReason: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
    };
    this.job = job;
    this.pauseRequested = false;
    await this.persist();

    this.runPromise = this.run(job);
    // run() handles its own errors; this guard only keeps an unexpected
    // rejection from becoming an unhandled rejection in the server.
    void this.runPromise.catch(() => undefined);

    return this.getStatus();
  }

  /**
   * Request a cooperative pause. Returns immediately with
   * `pauseRequested: true`; the pipeline stops at its next safe point
   * (seconds, bounded by the per-series deadlines), checkpoints the
   * unfinished ids, and the job becomes `paused` — then the modal can
   * close and Resume continues later, even after a server restart.
   */
  async pause(): Promise<ImportJobStatusResponse> {
    await this.ensureLoaded();

    if (this.job?.status !== 'running') {
      throw new ConflictException('There is no running import to pause.');
    }

    this.pauseRequested = true;
    this.job.pauseRequested = true;
    await this.persist();

    return this.getStatus();
  }

  /** Test/shutdown helper: resolves when the current job settles. */
  async whenIdle(): Promise<void> {
    await this.ensureLoaded();
    await this.runPromise?.catch(() => undefined);
  }

  private async run(job: ImportJobState): Promise<void> {
    const onProgress = (snapshot: ImportProgressSnapshot): void => {
      this.applySnapshot(job, snapshot);
    };

    try {
      const shouldPause = (): boolean => this.pauseRequested;
      const summary: ImportSummary =
        job.kind === 'resume'
          ? await this.importService.resumeCheckpoint(onProgress, {
              shouldPause,
              maxCandidates: MAX_CANDIDATES_PER_RUN,
            })
          : job.kind === 'good' || job.kind === 'good-dry-run'
            ? await this.importService.runGoodRated({
                dryRun: job.kind === 'good-dry-run',
                limit: MAX_CANDIDATES_PER_RUN,
                onProgress,
                shouldPause,
              })
            : await this.importService.runWeeklyCheck({
                sinceDays:
                  job.kind === 'deeper' ? DEEPER_JOB_DAYS : WEEKLY_JOB_DAYS,
                deeperSlice: job.kind === 'deeper',
                onProgress,
                shouldPause,
                maxCandidates: MAX_CANDIDATES_PER_RUN,
              });

      this.applySummary(job, summary);
    } catch (error) {
      job.status = 'stopped';
      job.phase = 'stopped';
      job.stoppedReason =
        error instanceof Error && error.message
          ? error.message.slice(0, 300)
          : 'The import stopped unexpectedly.';
      job.remaining = Math.max(0, job.totalToCheck - job.checked);
      job.pauseRequested = false;
      this.logger.error(
        `Admin import job ${job.kind} stopped: ${job.stoppedReason}`,
      );
    }

    job.finishedAt = new Date().toISOString();
    await this.persist();
  }

  private applySnapshot(
    job: ImportJobState,
    snapshot: ImportProgressSnapshot,
  ): void {
    if (this.job !== job || job.status !== 'running') {
      return;
    }

    job.found = snapshot.found;
    job.alreadyKnown = snapshot.alreadyKnown;
    job.newCandidates = Math.max(0, snapshot.found - snapshot.alreadyKnown);
    job.checked = snapshot.checked;
    job.totalToCheck = snapshot.totalToCheck;
    job.fetched = snapshot.fetched ?? job.fetched;
    job.deferred = snapshot.deferred ?? job.deferred;
    job.added = snapshot.added;
    job.review = snapshot.review;
    job.failed = snapshot.failed;
    job.remaining = snapshot.remaining;

    // Terminal phases are decided from the final summary in
    // applySummary, so a snapshot never flips the job to done early.
    if (
      snapshot.phase === 'finding' ||
      snapshot.phase === 'checking' ||
      snapshot.phase === 'adding'
    ) {
      job.phase = snapshot.phase;
      job.step = snapshot.phase;
    }

    if (snapshot.stoppedReason) {
      job.stoppedReason = snapshot.stoppedReason;
    }

    const now = Date.now();
    if (now - this.lastPersistAt >= PERSIST_THROTTLE_MS) {
      this.lastPersistAt = now;
      void this.persist();
    }
  }

  private applySummary(job: ImportJobState, summary: ImportSummary): void {
    const alreadyKnown = summary.alreadyKnown ?? 0;
    const totalToCheck =
      summary.candidatesThisRun ??
      (summary as WeeklyCheckSummary).newCandidates ??
      Math.max(0, summary.discovered - alreadyKnown);
    const checked = Math.min(
      totalToCheck,
      summary.imported +
        (summary.reviewListed ?? 0) +
        (summary.mappingSkipped ?? 0) +
        summary.failed,
    );
    const deferred = summary.deferredRemaining ?? 0;
    // A dry run checks nothing by design: its "remaining" is the
    // deferred backlog past this run's cap, not unchecked candidates,
    // and it must never look stopped for having checked 0.
    const remaining =
      job.kind === 'good-dry-run'
        ? deferred
        : (summary.checkpointRemaining ?? Math.max(0, totalToCheck - checked));

    job.found = summary.discovered;
    job.alreadyKnown = alreadyKnown;
    job.newCandidates =
      (summary as WeeklyCheckSummary).newCandidates ??
      Math.max(0, totalToCheck + deferred);
    job.totalToCheck = totalToCheck;
    job.checked = checked;
    job.deferred = deferred;
    job.pauseRequested = false;
    job.added = summary.imported;
    job.review = summary.reviewListed ?? 0;
    job.failed = summary.failed;
    job.retryDropped = summary.retryDroppedIds?.length ?? 0;
    job.retryQueued = Math.max(
      0,
      new Set([...(summary.failedIds ?? []), ...(summary.retryQueuedIds ?? [])])
        .size - job.retryDropped,
    );
    job.remaining = remaining;
    const weekly = summary as WeeklyCheckSummary;
    job.windowLabel =
      weekly.windowSince && weekly.windowUntil
        ? `${weekly.windowSince} to ${weekly.windowUntil}`
        : job.windowLabel;

    if (summary.paused) {
      job.status = 'paused';
      job.phase = 'paused';
      job.stoppedReason = null;
    } else if (summary.stoppedReason) {
      // Only a real early stop (TMDB 403 / exhausted 429, discovery
      // unreachable) reads as stopped. A run that checked its full
      // batch is done even when some series failed and were saved
      // for retry — labeling that "Import stopped" made a completed
      // 300-series run look like an error (2026-12-30).
      job.status = 'stopped';
      job.phase = 'stopped';
      job.stoppedReason = summary.stoppedReason;
    } else {
      // Done — possibly with a deferred backlog past the per-run cap
      // and/or failed series saved for retry, both checkpointed;
      // `remaining`/`deferred`/`retryQueued` carry those counts and
      // the modal offers Resume to continue through them.
      job.status = 'done';
      job.phase = 'done';
      job.step = 'adding';
      job.stoppedReason = null;
    }
  }

  private ensureLoaded(): Promise<void> {
    this.loadPromise ??= this.load();
    return this.loadPromise;
  }

  private async load(): Promise<void> {
    if (!this.statePath) {
      return;
    }

    try {
      const parsed: unknown = JSON.parse(
        await readFile(this.statePath, 'utf8'),
      );

      if (!isJobState(parsed)) {
        return;
      }

      // State files from before pause/cap lack the newer counters.
      parsed.fetched ??= 0;
      parsed.deferred ??= 0;
      parsed.retryQueued ??= 0;
      parsed.retryDropped ??= 0;
      parsed.newCandidates ??= 0;
      parsed.windowLabel ??= null;
      parsed.pauseRequested = false;
      this.job = parsed;

      if (parsed.status === 'running') {
        // The process restarted mid-job: the run is gone, but its
        // unfinished ids are in the import checkpoint for Resume.
        parsed.status = 'stopped';
        parsed.phase = 'stopped';
        parsed.stoppedReason =
          'The server restarted while this import was running. Resume to continue it.';
        parsed.finishedAt = new Date().toISOString();
        parsed.remaining = Math.max(
          parsed.remaining,
          parsed.totalToCheck - parsed.checked,
        );
        await this.persist();
      }
    } catch {
      // No state file yet (or unreadable): start idle.
      this.job = null;
    }
  }

  private persist(): Promise<void> {
    if (!this.statePath || !this.job) {
      return Promise.resolve();
    }

    const path = this.statePath;
    const contents = `${JSON.stringify(this.job, null, 2)}\n`;

    // Serialize writes so throttled progress persists cannot interleave
    // with the final one; write-then-rename keeps the file whole.
    this.writeChain = this.writeChain.then(async () => {
      try {
        await mkdir(dirname(path), { recursive: true });
        const tempPath = `${path}.tmp`;
        await writeFile(tempPath, contents, 'utf8');
        await rename(tempPath, path);
      } catch (error) {
        this.logger.warn(
          `Could not persist import job state: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    });

    return this.writeChain;
  }
}

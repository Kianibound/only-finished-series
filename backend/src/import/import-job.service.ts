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
 * - `deeper`: a bounded deeper search — the same weekly pipeline with a
 *   180-day window. Discovery already chunks windows over 31 days into
 *   sub-windows (per-chunk discover cap) and known ids are skipped
 *   before any detail fetch, so this safely catches finales missed in
 *   roughly the last six months without re-checking the library.
 * - `resume`: process exactly the checkpoint's remaining ids.
 *
 * Set IMPORT_JOB_STATE_PATH to override the state file, or to `off` to
 * keep state in memory only (same convention as the checkpoint path).
 */

export type ImportJobKind = 'weekly' | 'deeper' | 'resume';
export type ImportJobStatus = 'running' | 'done' | 'stopped';
export type ImportJobStep = 'finding' | 'checking' | 'adding';

export const WEEKLY_JOB_DAYS = 14;
export const DEEPER_JOB_DAYS = 180;

export interface ImportJobState {
  id: string;
  kind: ImportJobKind;
  status: ImportJobStatus;
  phase: ImportPhase;
  /** Last active stepper step, kept when phase becomes done/stopped. */
  step: ImportJobStep;
  found: number;
  alreadyKnown: number;
  checked: number;
  totalToCheck: number;
  added: number;
  review: number;
  failed: number;
  remaining: number;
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
    (job.kind === 'weekly' || job.kind === 'deeper' || job.kind === 'resume') &&
    (job.status === 'running' ||
      job.status === 'done' ||
      job.status === 'stopped') &&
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
      checked: 0,
      totalToCheck: 0,
      added: 0,
      review: 0,
      failed: 0,
      remaining: 0,
      stoppedReason: null,
      startedAt: new Date().toISOString(),
      finishedAt: null,
    };
    this.job = job;
    await this.persist();

    this.runPromise = this.run(job);
    // run() handles its own errors; this guard only keeps an unexpected
    // rejection from becoming an unhandled rejection in the server.
    void this.runPromise.catch(() => undefined);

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
      const summary: ImportSummary =
        job.kind === 'resume'
          ? await this.importService.resumeCheckpoint(onProgress)
          : await this.importService.runWeeklyCheck({
              sinceDays:
                job.kind === 'deeper' ? DEEPER_JOB_DAYS : WEEKLY_JOB_DAYS,
              onProgress,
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
    job.checked = snapshot.checked;
    job.totalToCheck = snapshot.totalToCheck;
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
      (summary as WeeklyCheckSummary).newCandidates ??
      Math.max(0, summary.discovered - alreadyKnown);
    const checked = Math.min(
      totalToCheck,
      summary.imported +
        (summary.reviewListed ?? 0) +
        (summary.mappingSkipped ?? 0) +
        summary.failed,
    );
    const remaining =
      summary.checkpointRemaining ?? Math.max(0, totalToCheck - checked);

    job.found = summary.discovered;
    job.alreadyKnown = alreadyKnown;
    job.totalToCheck = totalToCheck;
    job.checked = checked;
    job.added = summary.imported;
    job.review = summary.reviewListed ?? 0;
    job.failed = summary.failed;
    job.remaining = remaining;

    if (summary.stoppedReason || remaining > 0) {
      // Stopped early (TMDB 403/429) or transient failures were queued
      // in the checkpoint: either way Resume is the way forward.
      job.status = 'stopped';
      job.phase = 'stopped';
      job.stoppedReason =
        summary.stoppedReason ??
        'Some series could not be checked and were saved — resume to finish them.';
    } else {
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

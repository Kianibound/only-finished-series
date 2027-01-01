import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AdminGuard } from '../auth/guards/admin.guard';
import { ImportAdminController } from './import-admin.controller';
import { ImportJobService } from './import-job.service';
import type { ImportService } from './import.service';
import type {
  GoodRatedOptions,
  GoodRatedSummary,
  ImportProgressCallback,
  ImportSummary,
  WeeklyCheckOptions,
  WeeklyCheckSummary,
} from './import.types';

function weeklySummary(
  overrides: Partial<WeeklyCheckSummary> = {},
): WeeklyCheckSummary {
  return {
    discovered: 5,
    mapped: 3,
    imported: 2,
    skipped: 1,
    failed: 0,
    importedSeries: [],
    mappingSkipped: 0,
    reviewListed: 1,
    alreadyKnown: 2,
    newCandidates: 3,
    ...overrides,
  };
}

function goodSummary(
  overrides: Partial<GoodRatedSummary> = {},
): GoodRatedSummary {
  return {
    discovered: 3230,
    mapped: 280,
    imported: 250,
    skipped: 50,
    failed: 0,
    importedSeries: [],
    mappingSkipped: 10,
    reviewListed: 40,
    alreadyKnown: 2009,
    newCandidates: 1221,
    endedDiscovered: 2600,
    canceledDiscovered: 630,
    candidatesThisRun: 300,
    deferredRemaining: 921,
    runsNeeded: 5,
    checkpointRemaining: 921,
    ...overrides,
  };
}

describe('ImportJobService', () => {
  const runWeeklyCheck = vi.fn();
  const runGoodRated = vi.fn();
  const resumeCheckpoint = vi.fn();
  const getCheckpointInfo = vi.fn();

  const importService = {
    runWeeklyCheck,
    runGoodRated,
    resumeCheckpoint,
    getCheckpointInfo,
  } as unknown as ImportService;

  function makeService(statePath = 'off'): ImportJobService {
    return new ImportJobService(
      importService,
      new ConfigService({ IMPORT_JOB_STATE_PATH: statePath }),
    );
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getCheckpointInfo.mockResolvedValue({
      exists: false,
      remaining: 0,
      context: null,
      updatedAt: null,
    });
    runWeeklyCheck.mockResolvedValue(weeklySummary());
    runGoodRated.mockResolvedValue(goodSummary());
    resumeCheckpoint.mockResolvedValue(weeklySummary());
  });

  it('runs a weekly job through progress snapshots to a done summary', async () => {
    runWeeklyCheck.mockImplementation(
      async (options: WeeklyCheckOptions): Promise<WeeklyCheckSummary> => {
        options.onProgress?.({
          phase: 'finding',
          found: 5,
          alreadyKnown: 0,
          checked: 0,
          totalToCheck: 0,
          added: 0,
          review: 0,
          failed: 0,
          remaining: 0,
        });
        options.onProgress?.({
          phase: 'checking',
          found: 5,
          alreadyKnown: 2,
          checked: 3,
          totalToCheck: 3,
          added: 0,
          review: 1,
          failed: 0,
          remaining: 0,
        });
        options.onProgress?.({
          phase: 'adding',
          found: 5,
          alreadyKnown: 2,
          checked: 3,
          totalToCheck: 3,
          added: 2,
          review: 1,
          failed: 0,
          remaining: 0,
        });
        return weeklySummary();
      },
    );
    const service = makeService();

    const started = await service.start('weekly');
    // The mock finishes immediately, so start may already report done.
    expect(started.job?.kind).toBe('weekly');
    expect(['running', 'done']).toContain(started.job?.status);
    expect(runWeeklyCheck).toHaveBeenCalledWith(
      expect.objectContaining({ sinceDays: 14 }),
    );

    await service.whenIdle();
    const { job } = await service.getStatus();
    expect(job).toMatchObject({
      kind: 'weekly',
      status: 'done',
      phase: 'done',
      found: 5,
      alreadyKnown: 2,
      checked: 3,
      totalToCheck: 3,
      added: 2,
      review: 1,
      failed: 0,
      remaining: 0,
      stoppedReason: null,
    });
    expect(job?.finishedAt).not.toBeNull();
  });

  it('deeper search rotates 180-day windows through history', async () => {
    const service = makeService();

    await service.start('deeper');
    await service.whenIdle();

    expect(runWeeklyCheck).toHaveBeenCalledWith(
      expect.objectContaining({ sinceDays: 180, deeperSlice: true }),
    );
    expect((await service.getStatus()).job?.kind).toBe('deeper');
  });

  it('rejects a second start with 409 while a job is running', async () => {
    let release: (summary: WeeklyCheckSummary) => void = () => undefined;
    runWeeklyCheck.mockImplementation(
      () =>
        new Promise<WeeklyCheckSummary>((resolve) => {
          release = resolve;
        }),
    );
    const service = makeService();

    await service.start('weekly');
    await expect(service.start('deeper')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.start('resume')).rejects.toBeInstanceOf(
      ConflictException,
    );

    release(weeklySummary());
    await service.whenIdle();
    expect((await service.getStatus()).job?.status).toBe('done');
  });

  it('maps a stopped summary to stopped state with remaining for resume', async () => {
    runWeeklyCheck.mockResolvedValue(
      weeklySummary({
        imported: 1,
        reviewListed: 0,
        failed: 1,
        stoppedReason: 'TMDB returned 403',
        checkpointRemaining: 2,
      }),
    );
    const service = makeService();

    await service.start('weekly');
    await service.whenIdle();

    expect((await service.getStatus()).job).toMatchObject({
      status: 'stopped',
      phase: 'stopped',
      added: 1,
      failed: 1,
      remaining: 2,
      stoppedReason: 'TMDB returned 403',
    });
  });

  it('reports done, not stopped, when a completed run queues transient failures for retry', async () => {
    // Regression (2026-12-30): a run that checked its full batch but
    // had failures saved for retry was labeled "Import stopped",
    // which reads as an error. Only a real early stop is stopped.
    runWeeklyCheck.mockResolvedValue(
      weeklySummary({
        failed: 1,
        failedIds: [9],
        checkpointRemaining: 1,
      }),
    );
    const service = makeService();

    await service.start('weekly');
    await service.whenIdle();

    const { job } = await service.getStatus();
    expect(job?.status).toBe('done');
    expect(job?.remaining).toBe(1);
    expect(job?.retryQueued).toBe(1);
    expect(job?.stoppedReason).toBeNull();
  });

  it('reports done for a full 300 good run with failures and a deferred backlog', async () => {
    // Ehsan's exact scenario: 1,221 new, 300 checked, some failed and
    // saved, 921 deferred past the cap. checkpointRemaining (933)
    // exceeds deferred (921) by the failed count — that must not
    // flip a completed run to stopped.
    runGoodRated.mockResolvedValue(
      goodSummary({
        imported: 200,
        reviewListed: 78,
        mappingSkipped: 10,
        failed: 12,
        failedIds: [1, 2, 3, 4, 5, 6],
        retryQueuedIds: [7, 8, 9, 10, 11, 12],
        checkpointRemaining: 933,
      }),
    );
    const service = makeService();

    await service.start('good');
    await service.whenIdle();

    expect((await service.getStatus()).job).toMatchObject({
      kind: 'good',
      status: 'done',
      checked: 300,
      totalToCheck: 300,
      added: 200,
      review: 78,
      failed: 12,
      retryQueued: 12,
      retryDropped: 0,
      deferred: 921,
      remaining: 933,
      stoppedReason: null,
    });
  });

  it('resume requires a checkpoint and runs the checkpoint pipeline', async () => {
    const service = makeService();

    await expect(service.start('resume')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(resumeCheckpoint).not.toHaveBeenCalled();

    getCheckpointInfo.mockResolvedValue({
      exists: true,
      remaining: 4,
      context: 'weekly',
      updatedAt: '2026-12-18T00:00:00.000Z',
    });
    resumeCheckpoint.mockImplementation(
      async (onProgress?: ImportProgressCallback): Promise<ImportSummary> => {
        onProgress?.({
          phase: 'checking',
          found: 4,
          alreadyKnown: 1,
          checked: 3,
          totalToCheck: 3,
          added: 0,
          review: 0,
          failed: 0,
          remaining: 0,
        });
        return {
          discovered: 4,
          mapped: 3,
          imported: 3,
          skipped: 0,
          failed: 0,
          importedSeries: [],
          mappingSkipped: 0,
          reviewListed: 0,
          alreadyKnown: 1,
        };
      },
    );

    const started = await service.start('resume');
    expect(started.checkpoint).toMatchObject({ exists: true, remaining: 4 });
    await service.whenIdle();

    expect(resumeCheckpoint).toHaveBeenCalledTimes(1);
    expect((await service.getStatus()).job).toMatchObject({
      kind: 'resume',
      status: 'done',
      found: 4,
      alreadyKnown: 1,
      checked: 3,
      totalToCheck: 3,
      added: 3,
    });
  });

  it('marks a thrown error as stopped with its message', async () => {
    runWeeklyCheck.mockRejectedValue(new Error('TMDB is unreachable'));
    const service = makeService();

    await service.start('weekly');
    await service.whenIdle();

    expect((await service.getStatus()).job).toMatchObject({
      status: 'stopped',
      phase: 'stopped',
      stoppedReason: 'TMDB is unreachable',
    });
  });

  it('persists the last job and reloads it in a new instance', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'import-job-'));
    const statePath = join(dir, 'import-job.json');
    const service = makeService(statePath);

    await service.start('weekly');
    await service.whenIdle();

    const onDisk = JSON.parse(await readFile(statePath, 'utf8')) as {
      status: string;
      added: number;
    };
    expect(onDisk).toMatchObject({ status: 'done', added: 2 });

    const reloaded = makeService(statePath);
    expect((await reloaded.getStatus()).job).toMatchObject({
      kind: 'weekly',
      status: 'done',
      added: 2,
      review: 1,
    });
  });

  it('marks a persisted running job stopped after a restart', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'import-job-'));
    const statePath = join(dir, 'import-job.json');
    await writeFile(
      statePath,
      JSON.stringify({
        id: 'interrupted-job',
        kind: 'deeper',
        status: 'running',
        phase: 'checking',
        step: 'checking',
        found: 40,
        alreadyKnown: 10,
        checked: 12,
        totalToCheck: 30,
        added: 3,
        review: 2,
        failed: 0,
        remaining: 18,
        stoppedReason: null,
        startedAt: '2026-12-18T00:00:00.000Z',
        finishedAt: null,
      }),
      'utf8',
    );

    const service = makeService(statePath);
    const { job } = await service.getStatus();

    expect(job).toMatchObject({
      id: 'interrupted-job',
      status: 'stopped',
      phase: 'stopped',
      step: 'checking',
      remaining: 18,
    });
    expect(job?.stoppedReason).toContain('restarted');
    expect(job?.finishedAt).not.toBeNull();
  });

  it('pauses a running job, lands in paused state, and can resume after', async () => {
    let release: (summary: WeeklyCheckSummary) => void = () => undefined;
    let seenShouldPause: (() => boolean) | undefined;
    runWeeklyCheck.mockImplementation(
      (options: WeeklyCheckOptions) =>
        new Promise<WeeklyCheckSummary>((resolve) => {
          release = resolve;
          seenShouldPause = options.shouldPause;
          expect(options.maxCandidates).toBe(300);
        }),
    );
    const service = makeService();

    await service.start('deeper');
    const pausing = await service.pause();
    expect(pausing.job).toMatchObject({
      status: 'running',
      pauseRequested: true,
    });
    expect(seenShouldPause?.()).toBe(true);
    // Still running until the pipeline reaches a safe point.
    await expect(service.start('weekly')).rejects.toBeInstanceOf(
      ConflictException,
    );

    release(
      weeklySummary({
        discovered: 1700,
        alreadyKnown: 84,
        newCandidates: 1616,
        candidatesThisRun: 300,
        deferredRemaining: 1316,
        imported: 40,
        reviewListed: 10,
        mappingSkipped: 5,
        failed: 1,
        paused: true,
        checkpointRemaining: 1560,
      }),
    );
    await service.whenIdle();

    expect((await service.getStatus()).job).toMatchObject({
      status: 'paused',
      phase: 'paused',
      pauseRequested: false,
      totalToCheck: 300,
      checked: 56,
      deferred: 1316,
      remaining: 1560,
      stoppedReason: null,
    });
    await expect(service.pause()).rejects.toBeInstanceOf(ConflictException);

    // Resume is allowed from paused and gets the same per-run cap.
    getCheckpointInfo.mockResolvedValue({
      exists: true,
      remaining: 1560,
      context: 'weekly',
      updatedAt: '2026-12-18T00:00:00.000Z',
    });
    resumeCheckpoint.mockResolvedValue(weeklySummary());
    await service.start('resume');
    await service.whenIdle();
    expect(resumeCheckpoint).toHaveBeenCalledWith(
      expect.any(Function),
      expect.objectContaining({ maxCandidates: 300 }),
    );
    expect((await service.getStatus()).job?.status).toBe('done');
  });

  it('reports done with a deferred backlog when only the cap remains', async () => {
    runWeeklyCheck.mockResolvedValue(
      weeklySummary({
        discovered: 1700,
        alreadyKnown: 84,
        newCandidates: 1616,
        candidatesThisRun: 300,
        deferredRemaining: 1316,
        imported: 200,
        reviewListed: 90,
        mappingSkipped: 10,
        checkpointRemaining: 1316,
      }),
    );
    const service = makeService();

    await service.start('deeper');
    await service.whenIdle();

    expect((await service.getStatus()).job).toMatchObject({
      status: 'done',
      phase: 'done',
      totalToCheck: 300,
      checked: 300,
      deferred: 1316,
      remaining: 1316,
    });
  });

  it('keeps a persisted paused job paused after a restart', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'import-job-'));
    const statePath = join(dir, 'import-job.json');
    await writeFile(
      statePath,
      JSON.stringify({
        id: 'paused-job',
        kind: 'deeper',
        status: 'paused',
        phase: 'paused',
        step: 'checking',
        found: 1700,
        alreadyKnown: 84,
        checked: 56,
        totalToCheck: 300,
        fetched: 120,
        deferred: 1316,
        pauseRequested: false,
        added: 40,
        review: 10,
        failed: 1,
        remaining: 1560,
        stoppedReason: null,
        startedAt: '2026-12-18T00:00:00.000Z',
        finishedAt: '2026-12-18T01:00:00.000Z',
      }),
      'utf8',
    );

    const service = makeService(statePath);
    expect((await service.getStatus()).job).toMatchObject({
      id: 'paused-job',
      status: 'paused',
      phase: 'paused',
      step: 'checking',
      fetched: 120,
      deferred: 1316,
      remaining: 1560,
    });
  });

  it('starts idle when no state file exists', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'import-job-'));
    const service = makeService(join(dir, 'missing.json'));

    expect((await service.getStatus()).job).toBeNull();
  });

  it('runs the good sweep with the 300 cap and maps the full result', async () => {
    const service = makeService();

    await service.start('good');
    await service.whenIdle();

    expect(runGoodRated).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: false, limit: 300 }),
    );
    expect(runGoodRated.mock.calls[0]?.[0].onProgress).toBeTypeOf('function');
    expect(runGoodRated.mock.calls[0]?.[0].shouldPause).toBeTypeOf('function');
    expect((await service.getStatus()).job).toMatchObject({
      kind: 'good',
      status: 'done',
      found: 3230,
      alreadyKnown: 2009,
      newCandidates: 1221,
      checked: 300,
      totalToCheck: 300,
      added: 250,
      review: 40,
      deferred: 921,
      remaining: 921,
    });
  });

  it('maps a good dry run to done with deferred as remaining, never stopped', async () => {
    runGoodRated.mockResolvedValue(
      goodSummary({
        mapped: 0,
        imported: 0,
        skipped: 0,
        mappingSkipped: 0,
        reviewListed: 0,
        checkpointRemaining: undefined,
      }),
    );
    const service = makeService();

    await service.start('good-dry-run');
    await service.whenIdle();

    expect(runGoodRated).toHaveBeenCalledWith(
      expect.objectContaining({ dryRun: true, limit: 300 }),
    );
    expect((await service.getStatus()).job).toMatchObject({
      kind: 'good-dry-run',
      status: 'done',
      found: 3230,
      alreadyKnown: 2009,
      newCandidates: 1221,
      checked: 0,
      totalToCheck: 300,
      added: 0,
      review: 0,
      deferred: 921,
      remaining: 921,
      stoppedReason: null,
    });
  });

  it('pauses a running good sweep and rejects other starts meanwhile', async () => {
    let release: (summary: GoodRatedSummary) => void = () => undefined;
    let seenShouldPause: (() => boolean) | undefined;
    runGoodRated.mockImplementation(
      (options: GoodRatedOptions) =>
        new Promise<GoodRatedSummary>((resolve) => {
          release = resolve;
          seenShouldPause = options.shouldPause;
        }),
    );
    const service = makeService();

    await service.start('good');
    await expect(service.start('weekly')).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.start('good-dry-run')).rejects.toBeInstanceOf(
      ConflictException,
    );
    const pausing = await service.pause();
    expect(pausing.job).toMatchObject({
      kind: 'good',
      status: 'running',
      pauseRequested: true,
    });
    expect(seenShouldPause?.()).toBe(true);

    release(
      goodSummary({
        imported: 40,
        reviewListed: 10,
        mappingSkipped: 5,
        paused: true,
        checkpointRemaining: 1166,
      }),
    );
    await service.whenIdle();

    expect((await service.getStatus()).job).toMatchObject({
      kind: 'good',
      status: 'paused',
      phase: 'paused',
      pauseRequested: false,
      checked: 55,
      deferred: 921,
      remaining: 1166,
    });
  });
});

describe('ImportAdminController', () => {
  it('is guarded by AdminGuard like the other admin controllers', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      ImportAdminController,
    ) as unknown[];

    expect(guards).toContain(AdminGuard);
  });

  it('starts good and good-dry-run jobs and audit-logs both', async () => {
    const start = vi.fn().mockResolvedValue({ job: null, checkpoint: null });
    const record = vi.fn().mockResolvedValue(undefined);
    const controller = new ImportAdminController(
      { start } as never,
      { record } as never,
    );
    const user = { sub: 7 } as never;

    await controller.startGood(user);
    await controller.startGoodDryRun(user);

    expect(start).toHaveBeenNthCalledWith(1, 'good');
    expect(start).toHaveBeenNthCalledWith(2, 'good-dry-run');
    expect(record).toHaveBeenCalledWith(7, 'import.good', 'import_job');
    expect(record).toHaveBeenCalledWith(7, 'import.good-dry-run', 'import_job');
  });
});

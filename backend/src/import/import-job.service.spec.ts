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

describe('ImportJobService', () => {
  const runWeeklyCheck = vi.fn();
  const resumeCheckpoint = vi.fn();
  const getCheckpointInfo = vi.fn();

  const importService = {
    runWeeklyCheck,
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

  it('deeper search is the same pipeline with a 180-day window', async () => {
    const service = makeService();

    await service.start('deeper');
    await service.whenIdle();

    expect(runWeeklyCheck).toHaveBeenCalledWith(
      expect.objectContaining({ sinceDays: 180 }),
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

  it('treats queued transient failures as stopped so resume is offered', async () => {
    runWeeklyCheck.mockResolvedValue(
      weeklySummary({ failed: 1, checkpointRemaining: 1 }),
    );
    const service = makeService();

    await service.start('weekly');
    await service.whenIdle();

    const { job } = await service.getStatus();
    expect(job?.status).toBe('stopped');
    expect(job?.remaining).toBe(1);
    expect(job?.stoppedReason).toContain('resume');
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
});

describe('ImportAdminController', () => {
  it('is guarded by AdminGuard like the other admin controllers', () => {
    const guards = Reflect.getMetadata(
      '__guards__',
      ImportAdminController,
    ) as unknown[];

    expect(guards).toContain(AdminGuard);
  });
});

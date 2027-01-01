import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clearCheckpointIds,
  readCheckpoint,
  resolveCheckpointPath,
  writeCheckpoint,
} from './import-checkpoint';

async function tempCheckpointPath(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'import-checkpoint-'));
  return join(dir, 'data', 'import-checkpoint.json');
}

describe('import checkpoint', () => {
  it('resolves the default path and the off switch', () => {
    expect(resolveCheckpointPath(undefined)).toBe(
      join(process.cwd(), 'data', 'import-checkpoint.json'),
    );
    expect(resolveCheckpointPath('off')).toBeNull();
    expect(resolveCheckpointPath(' /tmp/x.json ')).toBe('/tmp/x.json');
  });

  it('writes, merges and reads back remaining/failed ids', async () => {
    const path = await tempCheckpointPath();

    await writeCheckpoint(path, {
      context: 'weekly',
      reason: 'TMDB 403',
      remainingIds: [3, 1, 3],
      failedIds: [3],
    });
    const merged = await writeCheckpoint(path, {
      context: 'import:rated',
      reason: 'TVmaze lookup error',
      remainingIds: [2, 3],
      failedIds: [2],
    });

    expect(merged?.remainingIds).toEqual([3, 1, 2]);
    expect(merged?.failedIds).toEqual([3, 2]);
    expect(merged?.context).toBe('import:rated');

    const read = await readCheckpoint(path);
    expect(read?.remainingIds).toEqual([3, 1, 2]);
    expect(JSON.parse(await readFile(path, 'utf8')).version).toBe(1);
  });

  it('clears processed ids and deletes the file when empty', async () => {
    const path = await tempCheckpointPath();

    await writeCheckpoint(path, {
      context: 'weekly',
      reason: 'TMDB 403',
      remainingIds: [1, 2],
      failedIds: [2],
    });

    const left = await clearCheckpointIds(path, [1]);
    expect(left?.remainingIds).toEqual([2]);
    expect(left?.failedIds).toEqual([2]);

    expect(await clearCheckpointIds(path, [2])).toBeNull();
    expect(await readCheckpoint(path)).toBeNull();
  });

  it('merges attempts and dead ids, and keeps the file while dead ids remain', async () => {
    const path = await tempCheckpointPath();

    await writeCheckpoint(path, {
      context: 'import:good',
      reason: 'transient failures queued for retry',
      remainingIds: [1, 2],
      failedIds: [1],
      attempts: { '1': 2 },
    });
    const merged = await writeCheckpoint(path, {
      context: 'import:good',
      reason: 'transient failures queued for retry',
      remainingIds: [2],
      attempts: { '1': 3 },
      deadIds: [1],
    });

    // Dead-lettered id leaves remaining, attempts keep the max.
    expect(merged?.remainingIds).toEqual([2]);
    expect(merged?.deadIds).toEqual([1]);
    expect(merged?.attempts).toEqual({ '1': 3 });

    // Clearing the last remaining id keeps the file for the dead list,
    // so later sweeps still skip the dead-lettered series.
    const left = await clearCheckpointIds(path, [2]);
    expect(left?.remainingIds).toEqual([]);
    expect(left?.deadIds).toEqual([1]);
    expect((await readCheckpoint(path))?.deadIds).toEqual([1]);
  });

  it('keeps the deeper-search cursor with nothing remaining, clears on wrap', async () => {
    const path = await tempCheckpointPath();

    await writeCheckpoint(path, {
      context: 'deeper',
      reason: 'covered a window',
      remainingIds: [],
      deeperNextUntil: '2026-07-05',
    });
    expect((await readCheckpoint(path))?.deeperNextUntil).toBe('2026-07-05');
    expect((await readCheckpoint(path))?.remainingIds).toEqual([]);

    // A later checkpoint write without a cursor keeps the rotation.
    await writeCheckpoint(path, {
      context: 'weekly',
      reason: 'backlog',
      remainingIds: [9],
    });
    expect((await readCheckpoint(path))?.deeperNextUntil).toBe('2026-07-05');

    // Clearing the backlog keeps the file for the cursor alone.
    const left = await clearCheckpointIds(path, [9]);
    expect(left?.remainingIds).toEqual([]);
    expect(left?.deeperNextUntil).toBe('2026-07-05');

    // Wrap: explicitly clearing the cursor removes it from disk.
    await writeCheckpoint(path, {
      context: 'deeper',
      reason: 'reached 1950, wrap to today',
      remainingIds: [],
      deeperNextUntil: null,
    });
    expect(await readCheckpoint(path)).toBeNull();
  });

  it('is a no-op when disabled or empty', async () => {
    expect(
      await writeCheckpoint(null, {
        context: 'weekly',
        reason: 'x',
        remainingIds: [1],
      }),
    ).toBeNull();

    const path = await tempCheckpointPath();
    expect(
      await writeCheckpoint(path, {
        context: 'weekly',
        reason: 'x',
        remainingIds: [],
      }),
    ).toBeNull();
    expect(await readCheckpoint(path)).toBeNull();
  });
});

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/**
 * Resume checkpoint for interrupted import runs.
 *
 * When a run stops early (TMDB 403 / exhausted 429) or some candidates fail
 * transiently (detail fetch error, TVmaze lookup error), the ids that were
 * not fully processed are written to `data/import-checkpoint.json`
 * (gitignored with the rest of backend/data/). Re-running an import script
 * with `--resume` processes exactly those ids instead of rediscovering
 * everything; ids that meanwhile entered the DB are skipped by the normal
 * known-id filter, so resuming is always safe.
 *
 * Set IMPORT_CHECKPOINT_PATH to override the location, or to `off` to
 * disable checkpointing entirely.
 */
export interface ImportCheckpoint {
  version: 1;
  createdAt: string;
  updatedAt: string;
  /** Which run produced it, e.g. 'weekly', 'import:rated'. */
  context: string;
  /** Why the run stopped / queued these ids. */
  reason: string;
  /** Candidate ids not fully processed yet (includes failedIds). */
  remainingIds: number[];
  /** Subset of remainingIds that already failed at least once. */
  failedIds: number[];
}

export function resolveCheckpointPath(
  configured: string | undefined,
): string | null {
  const value = configured?.trim();

  if (value === 'off') {
    return null;
  }

  return value || join(process.cwd(), 'data', 'import-checkpoint.json');
}

function uniqueIds(ids: number[]): number[] {
  return [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
}

export async function readCheckpoint(
  path: string | null,
): Promise<ImportCheckpoint | null> {
  if (!path) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      await readFile(path, 'utf8'),
    ) as Partial<ImportCheckpoint>;

    if (
      parsed.version !== 1 ||
      !Array.isArray(parsed.remainingIds) ||
      !Array.isArray(parsed.failedIds)
    ) {
      return null;
    }

    return {
      version: 1,
      createdAt: parsed.createdAt ?? new Date().toISOString(),
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      context: parsed.context ?? 'import',
      reason: parsed.reason ?? 'interrupted',
      remainingIds: uniqueIds(parsed.remainingIds),
      failedIds: uniqueIds(parsed.failedIds),
    };
  } catch {
    return null;
  }
}

/**
 * Merge `remainingIds`/`failedIds` into any existing checkpoint (union, so
 * a second interrupted run never loses ids queued by the first) and write
 * it back. Returns the stored checkpoint, or null when checkpointing is
 * disabled or there is nothing to store.
 */
export async function writeCheckpoint(
  path: string | null,
  input: {
    context: string;
    reason: string;
    remainingIds: number[];
    failedIds?: number[];
  },
): Promise<ImportCheckpoint | null> {
  if (!path) {
    return null;
  }

  const existing = await readCheckpoint(path);
  const remainingIds = uniqueIds([
    ...(existing?.remainingIds ?? []),
    ...input.remainingIds,
  ]);
  const failedIds = uniqueIds([
    ...(existing?.failedIds ?? []),
    ...(input.failedIds ?? []),
  ]).filter((id) => remainingIds.includes(id));

  if (remainingIds.length === 0) {
    return null;
  }

  const now = new Date().toISOString();
  const checkpoint: ImportCheckpoint = {
    version: 1,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    context: input.context,
    reason: input.reason,
    remainingIds,
    failedIds,
  };

  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');

  return checkpoint;
}

/**
 * Drop ids that have now been fully processed. Deletes the file when
 * nothing remains; returns what is left (null when fully cleared).
 */
export async function clearCheckpointIds(
  path: string | null,
  processedIds: number[],
): Promise<ImportCheckpoint | null> {
  if (!path) {
    return null;
  }

  const existing = await readCheckpoint(path);

  if (!existing) {
    return null;
  }

  const processed = new Set(processedIds);
  const remainingIds = existing.remainingIds.filter((id) => !processed.has(id));

  if (remainingIds.length === 0) {
    await rm(path, { force: true });
    return null;
  }

  const checkpoint: ImportCheckpoint = {
    ...existing,
    updatedAt: new Date().toISOString(),
    remainingIds,
    failedIds: existing.failedIds.filter((id) => remainingIds.includes(id)),
  };

  await writeFile(path, `${JSON.stringify(checkpoint, null, 2)}\n`, 'utf8');

  return checkpoint;
}

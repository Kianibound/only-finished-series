import type { Prisma } from '../generated/prisma/client';

/**
 * Locks the caller's WatchedSeries row inside a transaction and
 * reports whether it exists. Ending votes and verdicts are
 * watched-only, and unwatching deletes them in its own transaction;
 * without this lock a vote save racing an unwatch could check
 * "watched", lose the race, then upsert a vote for a series the
 * user no longer watches (counted in the public summary forever).
 * With the row locked, the unwatch delete waits for the vote
 * transaction to commit and then removes vote + mark together.
 */
export async function lockWatchedSeries(
  tx: Prisma.TransactionClient,
  userId: number,
  seriesId: number,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: number }[]>`
    SELECT id FROM "WatchedSeries"
    WHERE "userId" = ${userId} AND "seriesId" = ${seriesId}
    FOR UPDATE
  `;

  return rows.length > 0;
}

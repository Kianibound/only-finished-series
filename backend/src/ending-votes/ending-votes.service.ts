import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { lockWatchedSeries } from '../watched/watched-lock';
import type { UpsertEndingVoteDto } from './dto/upsert-ending-vote.dto';
import {
  loadEndingVoteSummary,
  type EndingVoteSummary,
  type MyEndingVoteResponse,
} from './ending-votes';

@Injectable()
export class EndingVotesService {
  constructor(private readonly prisma: PrismaService) {}

  private async findSeriesId(tmdbId: number): Promise<number> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: { id: true },
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    return series.id;
  }

  async summary(tmdbId: number): Promise<EndingVoteSummary> {
    const seriesId = await this.findSeriesId(tmdbId);
    return loadEndingVoteSummary(this.prisma, seriesId);
  }

  async getMine(userId: number, tmdbId: number): Promise<MyEndingVoteResponse> {
    const seriesId = await this.findSeriesId(tmdbId);

    const vote = await this.prisma.endingVote.findUnique({
      where: {
        userId_seriesId: { userId, seriesId },
      },
      select: { ending: true, satisfaction: true, worthIt: true },
    });

    return { vote: vote ?? null };
  }

  /**
   * One editable vote per user. Watched-only, like verdicts: an ending
   * opinion only counts from someone who actually finished the series.
   * Returns the fresh public summary so the UI updates in one round
   * trip.
   */
  async save(
    userId: number,
    tmdbId: number,
    dto: UpsertEndingVoteDto,
  ): Promise<EndingVoteSummary> {
    const seriesId = await this.findSeriesId(tmdbId);

    const answers = {
      ending: dto.ending,
      satisfaction: dto.satisfaction,
      worthIt: dto.worthIt,
    };

    // Watched check + upsert under the watched-row lock, so a
    // concurrent unwatch cannot slip between them and leave an
    // orphan vote (see watched-lock.ts).
    await this.prisma.$transaction(async (tx) => {
      if (!(await lockWatchedSeries(tx, userId, seriesId))) {
        throw new ForbiddenException(
          'Mark the series as watched before voting on the ending',
        );
      }

      await tx.endingVote.upsert({
        where: {
          userId_seriesId: { userId, seriesId },
        },
        create: { userId, seriesId, ...answers },
        update: answers,
        select: { id: true },
      });
    });

    return loadEndingVoteSummary(this.prisma, seriesId);
  }

  async remove(userId: number, tmdbId: number): Promise<{ success: true }> {
    const seriesId = await this.findSeriesId(tmdbId);

    const result = await this.prisma.endingVote.deleteMany({
      where: { userId, seriesId },
    });

    if (result.count === 0) {
      throw new NotFoundException('Ending vote not found');
    }

    return { success: true };
  }
}

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CommentVoteValue } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { CommentRateLimiter } from './comment-rate-limiter';
import type { ListCommentsQueryDto } from './dto/list-comments-query.dto';
import type {
  CommentItem,
  CommentVoteResponse,
  MyCommentVotes,
  PaginatedCommentsResponse,
} from './comments.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

const COMMENT_SELECT = {
  id: true,
  body: true,
  isSpoiler: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

interface VoteCounts {
  likes: number;
  dislikes: number;
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimiter: CommentRateLimiter,
  ) {}

  async list(
    tmdbId: number,
    query: ListCommentsQueryDto,
  ): Promise<PaginatedCommentsResponse> {
    const series = await this.findSeries(tmdbId);
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);

    const [items, total] = await this.prisma.$transaction([
      this.prisma.comment.findMany({
        where: { seriesId: series.id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: COMMENT_SELECT,
      }),
      this.prisma.comment.count({
        where: { seriesId: series.id },
      }),
    ]);

    const counts = await this.fetchVoteCounts(items.map((item) => item.id));

    return {
      items: items.map((item) => ({
        ...item,
        likes: counts.get(item.id)?.likes ?? 0,
        dislikes: counts.get(item.id)?.dislikes ?? 0,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async create(
    userId: number,
    tmdbId: number,
    body: string,
    isSpoiler: boolean,
  ): Promise<CommentItem> {
    const series = await this.findSeries(tmdbId);
    this.rateLimiter.assertAllowed(userId);

    const comment = await this.prisma.comment.create({
      data: {
        userId,
        seriesId: series.id,
        body,
        isSpoiler,
      },
      select: COMMENT_SELECT,
    });

    return { ...comment, likes: 0, dislikes: 0 };
  }

  async vote(
    userId: number,
    commentId: number,
    value: CommentVoteValue,
  ): Promise<CommentVoteResponse> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    const existing = await this.prisma.commentVote.findUnique({
      where: { userId_commentId: { userId, commentId } },
      select: { value: true },
    });

    let myVote: CommentVoteValue | null;

    if (!existing) {
      await this.prisma.commentVote.create({
        data: { userId, commentId, value },
      });
      myVote = value;
    } else if (existing.value === value) {
      await this.prisma.commentVote.delete({
        where: { userId_commentId: { userId, commentId } },
      });
      myVote = null;
    } else {
      await this.prisma.commentVote.update({
        where: { userId_commentId: { userId, commentId } },
        data: { value },
      });
      myVote = value;
    }

    const counts = await this.fetchVoteCounts([commentId]);

    return {
      likes: counts.get(commentId)?.likes ?? 0,
      dislikes: counts.get(commentId)?.dislikes ?? 0,
      myVote,
    };
  }

  async listMyVotes(userId: number, tmdbId: number): Promise<MyCommentVotes> {
    const series = await this.findSeries(tmdbId);
    const votes = await this.prisma.commentVote.findMany({
      where: {
        userId,
        comment: { seriesId: series.id },
      },
      select: {
        commentId: true,
        value: true,
      },
    });

    const result: MyCommentVotes = {};

    for (const vote of votes) {
      result[vote.commentId] = vote.value;
    }

    return result;
  }

  async remove(userId: number, commentId: number): Promise<{ success: true }> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: {
        userId: true,
      },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    if (comment.userId !== userId) {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { role: true },
      });

      if (user?.role !== 'ADMIN') {
        throw new ForbiddenException('You can only delete your own comments');
      }
    }

    await this.prisma.comment.delete({
      where: { id: commentId },
    });

    return { success: true };
  }

  private async fetchVoteCounts(
    commentIds: number[],
  ): Promise<Map<number, VoteCounts>> {
    const counts = new Map<number, VoteCounts>();

    if (commentIds.length === 0) {
      return counts;
    }

    const rows = await this.prisma.commentVote.groupBy({
      by: ['commentId', 'value'],
      where: {
        commentId: { in: commentIds },
      },
      _count: {
        _all: true,
      },
    });

    for (const row of rows) {
      const entry = counts.get(row.commentId) ?? { likes: 0, dislikes: 0 };

      if (row.value === 'LIKE') {
        entry.likes = row._count._all;
      } else {
        entry.dislikes = row._count._all;
      }

      counts.set(row.commentId, entry);
    }

    return counts;
  }

  private async findSeries(tmdbId: number): Promise<{ id: number }> {
    const series = await this.prisma.series.findUnique({
      where: { tmdbId },
      select: { id: true },
    });

    if (!series) {
      throw new NotFoundException('Series not found');
    }

    return series;
  }
}

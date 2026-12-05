import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { CommentVoteValue, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import { BadgesService } from '../badges/badges.service';
import { CommentRateLimiter } from './comment-rate-limiter';
import { SpamFilterService } from './spam-filter.service';
import { TurnstileService } from '../common/turnstile.service';
import type { ListAdminCommentsQueryDto } from './dto/list-admin-comments-query.dto';
import type { ListCommentsQueryDto } from './dto/list-comments-query.dto';
import type {
  AdminCommentItem,
  AdminCommentsResponse,
  CommentItem,
  CommentVoteResponse,
  MyCommentVotes,
  PaginatedCommentsResponse,
  PaginatedMyCommentsResponse,
  ReportCommentResponse,
} from './comments.types';

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
const ADMIN_DEFAULT_LIMIT = 30;
const REPORT_HIDE_THRESHOLD = 3;

const COMMENT_SELECT = {
  id: true,
  body: true,
  isSpoiler: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      name: true,
    },
  },
} as const;

const MY_COMMENT_SELECT = {
  id: true,
  body: true,
  isSpoiler: true,
  isHidden: true,
  createdAt: true,
  updatedAt: true,
  series: {
    select: {
      tmdbId: true,
      title: true,
      originalTitle: true,
      posterPath: true,
    },
  },
} as const;

const ADMIN_COMMENT_SELECT = {
  id: true,
  body: true,
  isSpoiler: true,
  isHidden: true,
  createdAt: true,
  user: {
    select: {
      id: true,
      name: true,
    },
  },
  series: {
    select: {
      tmdbId: true,
      title: true,
      originalTitle: true,
      posterPath: true,
    },
  },
  _count: {
    select: {
      reports: true,
    },
  },
} as const;

interface VoteCounts {
  likes: number;
  dislikes: number;
}

export interface CreateCommentOptions {
  ip?: string;
  honeypot?: string;
  turnstileToken?: string;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class CommentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rateLimiter: CommentRateLimiter,
    private readonly spamFilter: SpamFilterService,
    private readonly turnstile: TurnstileService,
    private readonly badges?: BadgesService,
  ) {}

  async list(
    tmdbId: number,
    query: ListCommentsQueryDto,
  ): Promise<PaginatedCommentsResponse> {
    const series = await this.findSeries(tmdbId);
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const where = { seriesId: series.id, isHidden: false };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: COMMENT_SELECT,
      }),
      this.prisma.comment.count({
        where,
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
    options: CreateCommentOptions = {},
  ): Promise<CommentItem> {
    this.spamFilter.assertHuman(options.honeypot);
    this.spamFilter.assertClean(body);
    await this.turnstile.assertValid(options.turnstileToken);

    const series = await this.findSeries(tmdbId);
    this.rateLimiter.assertAllowed(userId, options.ip);

    const comment = await this.prisma.comment.create({
      data: {
        userId,
        seriesId: series.id,
        body,
        isSpoiler,
      },
      select: COMMENT_SELECT,
    });

    try {
      await this.badges?.recheckComments(userId);
    } catch {
      // Badge awards never block the comment.
    }

    return { ...comment, likes: 0, dislikes: 0 };
  }

  async listMine(
    userId: number,
    query: ListCommentsQueryDto,
  ): Promise<PaginatedMyCommentsResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? DEFAULT_LIMIT, MAX_LIMIT);
    const where = { userId };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.comment.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: MY_COMMENT_SELECT,
      }),
      this.prisma.comment.count({
        where,
      }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async update(
    userId: number,
    commentId: number,
    body: string,
    isSpoiler?: boolean,
  ): Promise<CommentItem> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { userId: true, isSpoiler: true },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    if (comment.userId !== userId) {
      throw new ForbiddenException('You can only edit your own comments');
    }

    this.spamFilter.assertClean(body);

    const updated = await this.prisma.comment.update({
      where: { id: commentId },
      data: {
        body,
        isSpoiler: isSpoiler ?? comment.isSpoiler,
      },
      select: COMMENT_SELECT,
    });
    const counts = await this.fetchVoteCounts([commentId]);

    return {
      ...updated,
      likes: counts.get(commentId)?.likes ?? 0,
      dislikes: counts.get(commentId)?.dislikes ?? 0,
    };
  }

  async report(
    userId: number,
    commentId: number,
  ): Promise<ReportCommentResponse> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, isHidden: true },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    try {
      await this.prisma.commentReport.create({
        data: { userId, commentId },
      });
    } catch (error) {
      if (!isUniqueConstraintError(error)) {
        throw error;
      }
    }

    const reports = await this.prisma.commentReport.count({
      where: { commentId },
    });
    let isHidden = comment.isHidden;

    if (reports >= REPORT_HIDE_THRESHOLD && !isHidden) {
      await this.prisma.comment.update({
        where: { id: commentId },
        data: { isHidden: true },
      });
      isHidden = true;
    }

    return { reports, isHidden };
  }

  async listForAdmin(
    query: ListAdminCommentsQueryDto,
  ): Promise<AdminCommentsResponse> {
    const page = query.page ?? DEFAULT_PAGE;
    const limit = Math.min(query.limit ?? ADMIN_DEFAULT_LIMIT, MAX_LIMIT * 2);
    const where: Prisma.CommentWhereInput = {};
    const filter = query.filter ?? 'all';

    if (filter === 'reported') {
      where.reports = { some: {} };
    } else if (filter === 'hidden') {
      where.isHidden = true;
    } else if (filter === 'series') {
      if (query.series !== undefined) {
        where.series = { is: { tmdbId: query.series } };
      }
    }

    const [comments, all, reported, hidden, grouped] =
      await this.prisma.$transaction([
        this.prisma.comment.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          select: ADMIN_COMMENT_SELECT,
        }),
        this.prisma.comment.count(),
        this.prisma.comment.count({ where: { reports: { some: {} } } }),
        this.prisma.comment.count({ where: { isHidden: true } }),
        this.prisma.comment.groupBy({
          by: ['seriesId'],
          _count: { _all: true },
        }),
      ]);

    const seriesRows = await this.prisma.series.findMany({
      where: { id: { in: grouped.map((row) => row.seriesId) } },
      select: { tmdbId: true, title: true },
      orderBy: { title: 'asc' },
    });

    const items: AdminCommentItem[] = comments
      .map((comment) => ({
        id: comment.id,
        body: comment.body,
        isSpoiler: comment.isSpoiler,
        isHidden: comment.isHidden,
        createdAt: comment.createdAt,
        user: comment.user,
        reports: comment._count.reports,
        series: comment.series,
      }))
      .sort((a, b) => {
        const aPriority = a.isHidden || a.reports > 0 ? 1 : 0;
        const bPriority = b.isHidden || b.reports > 0 ? 1 : 0;

        if (aPriority !== bPriority) {
          return bPriority - aPriority;
        }

        return b.createdAt.getTime() - a.createdAt.getTime();
      });

    const total = items.length;
    const start = (page - 1) * limit;

    return {
      items: items.slice(start, start + limit),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      counts: { all, reported, hidden },
      seriesOptions: seriesRows,
    };
  }

  async setHidden(
    commentId: number,
    isHidden: boolean,
  ): Promise<{ success: true; isHidden: boolean }> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    await this.prisma.comment.update({
      where: { id: commentId },
      data: { isHidden },
    });

    return { success: true, isHidden };
  }

  async vote(
    userId: number,
    commentId: number,
    value: CommentVoteValue,
  ): Promise<CommentVoteResponse> {
    const comment = await this.prisma.comment.findUnique({
      where: { id: commentId },
      select: { id: true, userId: true },
    });

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    const existing = await this.prisma.commentVote.findUnique({
      where: { userId_commentId: { userId, commentId } },
      select: { value: true },
    });

    // Self-voting is not allowed, but a pre-existing self-vote (created before
    // this rule) must still be removable by sending the same value again.
    if (comment.userId === userId && !(existing && existing.value === value)) {
      throw new ForbiddenException('You cannot vote on your own comment');
    }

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

import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CommentRateLimiter } from './comment-rate-limiter';
import type { ListCommentsQueryDto } from './dto/list-comments-query.dto';
import type { CommentItem, PaginatedCommentsResponse } from './comments.types';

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

    return {
      items,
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

    return this.prisma.comment.create({
      data: {
        userId,
        seriesId: series.id,
        body,
        isSpoiler,
      },
      select: COMMENT_SELECT,
    });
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

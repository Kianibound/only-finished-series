import { IsIn } from 'class-validator';
import type { CommentVoteValue } from '../../generated/prisma/client';

export const COMMENT_VOTE_VALUES = ['LIKE', 'DISLIKE'] as const;

export class VoteCommentDto {
  @IsIn(COMMENT_VOTE_VALUES)
  value!: CommentVoteValue;
}

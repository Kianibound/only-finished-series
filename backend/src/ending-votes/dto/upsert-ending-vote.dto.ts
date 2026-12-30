import { IsIn } from 'class-validator';
import type {
  EndingKind,
  EndingSatisfaction,
  JourneyWorth,
} from '../../generated/prisma/client';

export const ENDING_KINDS = ['CLOSED', 'OPEN', 'UNFINISHED'] as const;
export const ENDING_SATISFACTIONS = [
  'SATISFIED',
  'MIXED',
  'UNSATISFIED',
] as const;
export const JOURNEY_WORTHS = ['YES', 'MAYBE', 'NO'] as const;

/**
 * Allowlisted input: exactly the three enum answers, nothing else
 * (the global ValidationPipe rejects unknown fields).
 */
export class UpsertEndingVoteDto {
  @IsIn(ENDING_KINDS)
  ending!: EndingKind;

  @IsIn(ENDING_SATISFACTIONS)
  satisfaction!: EndingSatisfaction;

  @IsIn(JOURNEY_WORTHS)
  worthIt!: JourneyWorth;
}

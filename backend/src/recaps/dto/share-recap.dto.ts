import { IsIn } from 'class-validator';
import {
  SHARE_NETWORKS,
  type ShareNetwork,
} from '../../puzzles/dto/puzzle.dto';

export class ShareRecapDto {
  @IsIn(SHARE_NETWORKS)
  network!: ShareNetwork;
}

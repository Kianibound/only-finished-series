import { Injectable } from '@nestjs/common';
import { join } from 'node:path';
import { appendReviewEntry } from './review.writer';
import type { ReviewEntryInput } from './review.writer';

@Injectable()
export class ImportReviewService {
  private readonly filePath = join(process.cwd(), 'data', 'import-review.md');

  async record(input: ReviewEntryInput): Promise<boolean> {
    return appendReviewEntry(this.filePath, input);
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

const DB_CHECK_TIMEOUT_MS = 3_000;

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  check(): { status: 'ok' } {
    return { status: 'ok' };
  }

  async checkDatabase(): Promise<boolean> {
    let timer: NodeJS.Timeout | undefined;

    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('Database health check timed out')),
            DB_CHECK_TIMEOUT_MS,
          );
          timer.unref();
        }),
      ]);

      return true;
    } catch {
      return false;
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  }
}

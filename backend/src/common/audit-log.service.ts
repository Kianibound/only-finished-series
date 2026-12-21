import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

/**
 * Durable record of admin actions (who did what to which target,
 * when). Stores ids only — never secrets, tokens, or request bodies.
 * A failed audit write is logged loudly but does not roll back the
 * admin action itself.
 */
@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(
    actorId: number,
    action: string,
    targetType: string,
    targetId?: number,
  ): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: { actorId, action, targetType, targetId: targetId ?? null },
      });
    } catch (error) {
      this.logger.error(
        `Failed to write audit log for ${action} by user ${actorId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}

import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { AuditLogService } from './audit-log.service';

describe('AuditLogService', () => {
  it('records actor, action, and target ids only', async () => {
    const create = vi.fn().mockResolvedValue({});
    const prisma = {
      auditLog: { create },
    } as unknown as PrismaService;
    const service = new AuditLogService(prisma);

    await service.record(3, 'comment.hide', 'comment', 42);

    expect(create).toHaveBeenCalledWith({
      data: {
        actorId: 3,
        action: 'comment.hide',
        targetType: 'comment',
        targetId: 42,
      },
    });
  });

  it('does not throw when the audit write fails', async () => {
    const create = vi.fn().mockRejectedValue(new Error('db down'));
    const prisma = {
      auditLog: { create },
    } as unknown as PrismaService;
    const service = new AuditLogService(prisma);

    await expect(
      service.record(3, 'import.weekly', 'import_job'),
    ).resolves.toBeUndefined();
  });
});

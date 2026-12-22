import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service';
import { AdminService } from './admin.service';

describe('AdminService', () => {
  const userFindUnique = vi.fn();
  const userUpdate = vi.fn();
  const userCreate = vi.fn();

  const prisma = {
    user: {
      findUnique: userFindUnique,
      update: userUpdate,
      create: userCreate,
    },
  } as unknown as PrismaService;

  const service = new AdminService(prisma);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a new admin with a hashed password', async () => {
    userFindUnique.mockResolvedValue(null);
    userCreate.mockResolvedValue({ id: 1 });

    const result = await service.createOrPromote(
      ' New@Example.com ',
      'Password123',
    );

    expect(result).toBe('created');
    expect(userCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'new@example.com',
        role: 'ADMIN',
        name: 'Admin',
        emailVerifiedAt: expect.any(Date),
        passwordHash: expect.any(String),
      }),
    });

    const created = userCreate.mock.calls[0]?.[0]?.data;
    expect(created.passwordHash).not.toBe('Password123');
  });

  it('promotes an existing user and resets the password', async () => {
    userFindUnique.mockResolvedValue({ id: 5 });
    userUpdate.mockResolvedValue({});

    const result = await service.createOrPromote(
      'admin@example.com',
      'Password123',
    );

    expect(result).toBe('promoted');
    expect(userUpdate).toHaveBeenCalledWith({
      where: { id: 5 },
      data: {
        passwordHash: expect.any(String),
        role: 'ADMIN',
        emailVerifiedAt: expect.any(Date),
      },
    });
    expect(userCreate).not.toHaveBeenCalled();
  });
});

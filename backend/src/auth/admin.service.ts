import { Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../database/prisma.service';

export type AdminUpsertResult = 'created' | 'promoted';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async createOrPromote(
    email: string,
    password: string,
  ): Promise<AdminUpsertResult> {
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await argon2.hash(password);
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      await this.prisma.user.update({
        where: { id: existing.id },
        data: { passwordHash, role: 'ADMIN', emailVerifiedAt: new Date() },
      });

      return 'promoted';
    }

    await this.prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        role: 'ADMIN',
        name: 'Admin',
        emailVerifiedAt: new Date(),
      },
    });

    return 'created';
  }
}

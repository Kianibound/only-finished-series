import { Injectable, NotFoundException } from '@nestjs/common';
import type { User } from '../generated/prisma/client';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../database/prisma.service';
import type { UserProfile } from './users.types';

const USER_PROFILE_SELECT = {
  id: true,
  email: true,
  name: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findForAuth(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async create(data: {
    email: string;
    passwordHash: string | null;
    name: string;
  }): Promise<UserProfile> {
    return this.prisma.user.create({
      data,
      select: USER_PROFILE_SELECT,
    });
  }

  async getProfile(userId: number): Promise<UserProfile> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: USER_PROFILE_SELECT,
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return user;
  }

  async updateName(userId: number, name: string): Promise<UserProfile> {
    return this.prisma.user.update({
      where: { id: userId },
      data: { name },
      select: USER_PROFILE_SELECT,
    });
  }
}

import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import type { ImportCredit } from './import.types';

@Injectable()
export class CreditsService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertCreditsForSeries(
    seriesId: number,
    credits: ImportCredit[],
  ): Promise<void> {
    const byKey = new Map<string, ImportCredit>();

    for (const credit of credits) {
      const key = `${credit.personTmdbId}:${credit.role}`;
      byKey.set(key, credit);
    }

    const data = [...byKey.values()].map((credit) => ({
      seriesId,
      personTmdbId: credit.personTmdbId,
      name: credit.name,
      role: credit.role,
      character: credit.character,
      order: credit.order,
      profilePath: credit.profilePath,
    }));

    await this.prisma.$transaction([
      this.prisma.credit.deleteMany({ where: { seriesId } }),
      ...(data.length > 0 ? [this.prisma.credit.createMany({ data })] : []),
    ]);
  }
}

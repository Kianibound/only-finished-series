import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  buildSeriesSlugFromSeries,
  parseSeriesTmdbId,
} from '@/lib/series-slug';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3000';

interface SeriesSlugRecord {
  tmdbId: number;
  title: string;
  originalTitle: string;
}

export async function proxy(request: NextRequest) {
  const slug = request.nextUrl.pathname.slice('/series/'.length);
  const tmdbId = parseSeriesTmdbId(slug);

  if (!tmdbId) {
    return NextResponse.next();
  }

  try {
    const response = await fetch(`${API_URL}/series/${tmdbId}`, {
      cache: 'no-store',
    });

    if (!response.ok) {
      return NextResponse.next();
    }

    const series = (await response.json()) as SeriesSlugRecord;
    const canonicalSlug = buildSeriesSlugFromSeries(
      series.originalTitle,
      series.title,
      series.tmdbId,
    );

    if (canonicalSlug !== slug) {
      return NextResponse.redirect(
        new URL(`/series/${canonicalSlug}`, request.url),
        301,
      );
    }
  } catch {
    return NextResponse.next();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/series/:path*'],
};

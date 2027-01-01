import type { Metadata } from 'next';
import Link from 'next/link';
import { PuzzleShareCard } from '@/components/puzzle-share-card';
import { SiteHeader } from '@/components/site-header';
import {
  parseShareParams,
  SHARE_VARIANTS,
  SHARE_TITLE,
  SITE_NAME,
  shareImagePath,
  sharePagePath,
} from '@/lib/puzzle-share';
import { getSiteUrl } from '@/lib/site-url';
import { MutedText, buttonClasses } from '@/components/ui';

export const instant = false;

type SearchParams = Record<string, string | string[] | undefined>;

interface SharePageProps {
  searchParams: Promise<SearchParams>;
}

function toSearchParams(raw: SearchParams): URLSearchParams {
  const params = new URLSearchParams();

  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') {
      params.set(key, value);
    } else if (Array.isArray(value) && value[0] !== undefined) {
      params.set(key, value[0]);
    }
  }

  return params;
}

export async function generateMetadata({
  searchParams,
}: SharePageProps): Promise<Metadata> {
  const data = parseShareParams(toSearchParams(await searchParams));
  const dimensions = SHARE_VARIANTS[data.variant];
  const image = new URL(
    shareImagePath(data, data.variant),
    getSiteUrl(),
  ).toString();
  const shareUrl = new URL(
    sharePagePath(data, data.variant),
    getSiteUrl(),
  ).toString();
  const title = `${SHARE_TITLE} · Puzzle #${data.puzzleNumber}`;
  const description = `${data.points} points on ${SITE_NAME}.`;

  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      type: 'website',
      siteName: 'EndWrap',
      title,
      description,
      url: shareUrl,
      images: [
        {
          url: image,
          width: dimensions.width,
          height: dimensions.height,
          alt: title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}

export default async function PuzzleSharePage({
  searchParams,
}: SharePageProps) {
  const data = parseShareParams(toSearchParams(await searchParams));

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-lg px-4 py-10">
        <PuzzleShareCard data={data} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/puzzles" className={buttonClasses('primary', 'md')}>
            Play this week’s puzzle
          </Link>
          <MutedText size="xs" as="span">
            {SITE_NAME}
          </MutedText>
        </div>
      </main>
    </div>
  );
}

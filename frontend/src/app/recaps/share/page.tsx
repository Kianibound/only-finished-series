import type { Metadata } from 'next';
import Link from 'next/link';
import { RecapShareCard } from '@/components/recap-share-card';
import { SiteHeader } from '@/components/site-header';
import { SITE_NAME, SHARE_VARIANTS } from '@/lib/puzzle-share';
import {
  parseRecapShareParams,
  recapShareImagePath,
  recapSharePagePath,
} from '@/lib/recap-share';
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
  const data = parseRecapShareParams(toSearchParams(await searchParams));
  const dimensions = SHARE_VARIANTS[data.variant];
  const image = new URL(
    recapShareImagePath(data, data.variant),
    getSiteUrl(),
  ).toString();
  const shareUrl = new URL(
    recapSharePagePath(data, data.variant),
    getSiteUrl(),
  ).toString();
  const title = `My ${data.periodLabel} watching recap · ${SITE_NAME}`;
  const description = `${data.seriesCount} series finished · ≈ ${data.hours} hours watched on ${SITE_NAME}.`;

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

export default async function RecapSharePage({ searchParams }: SharePageProps) {
  const data = parseRecapShareParams(toSearchParams(await searchParams));

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-lg px-4 py-10">
        <RecapShareCard data={data} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/profile?tab=recaps"
            className={buttonClasses('primary', 'md')}
          >
            Build your recap
          </Link>
          <MutedText size="xs" as="span">
            {SITE_NAME}
          </MutedText>
        </div>
      </main>
    </div>
  );
}

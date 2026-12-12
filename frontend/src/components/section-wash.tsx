import Image from 'next/image';
import { imageUrl } from '@/lib/images';
import type { ReactNode } from 'react';

export type SectionTone = 'wash' | 'plain';

interface SectionToneWrapProps {
  tone: SectionTone;
  /** TMDB backdrop path for wash sections; plain sections ignore it. */
  backdropPath?: string | null;
  className?: string;
  children: ReactNode;
}

/**
 * One-by-one alternating section treatment (V1): wash sections sit over a
 * blurred series backdrop (opacity .38) that melts into the page at the
 * edges; plain sections get a neutral panel tint with hairline borders so
 * the alternation reads at a glance.
 */
export function SectionToneWrap({
  tone,
  backdropPath,
  className = '',
  children,
}: SectionToneWrapProps) {
  if (tone === 'plain') {
    return (
      <div
        className={`relative rounded-[26px] border-y border-white/5 bg-white/[0.025] px-3 py-5 sm:px-5 ${className}`}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={`relative isolate rounded-[26px] px-3 py-5 sm:px-5 ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[26px] opacity-[0.38] [contain:paint]"
      >
        {backdropPath ? (
          <Image
            decoding="async"
            src={imageUrl(backdropPath, 'wash') ?? ''}
            unoptimized
            loading="lazy"
            alt=""
            fill
            sizes="(max-width: 1280px) 100vw, 1280px"
            className="section-wash-img object-cover"
          />
        ) : null}
        <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/70 via-zinc-950/25 to-zinc-950/70" />
      </div>
      {children}
    </div>
  );
}

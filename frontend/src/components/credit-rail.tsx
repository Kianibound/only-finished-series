import { imageUrl } from '@/lib/images';
import { ImageWithFallback } from '@/components/image-with-fallback';
import type { CreditDetail } from '@/lib/series-detail-data';

interface CreditRailProps {
  credits: CreditDetail[];
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return '??';
  }

  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function creditRole(credit: CreditDetail): string {
  if (credit.role === 'CAST') {
    return credit.character?.trim() || 'Cast';
  }

  if (credit.role === 'DIRECTOR') {
    return 'Director';
  }

  if (credit.role === 'WRITER') {
    return 'Writer';
  }

  return 'Creator';
}

/**
 * Compact Cast & Crew: an overlapping face stack (spreads on hover)
 * above name pills. Every credit stays visible in the pills — nothing
 * is hidden behind scrolling.
 */
export function CreditRail({ credits }: CreditRailProps) {
  if (credits.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="cast-crew-heading">
      <h2
        id="cast-crew-heading"
        className="text-[23px] font-extrabold tracking-tight"
      >
        Cast &amp; Crew
      </h2>

      <div className="cast-stack" aria-hidden="true">
        {credits.slice(0, 12).map((credit) => {
          const profileUrl = credit.profilePath
            ? imageUrl(credit.profilePath, 'cast')
            : null;

          return (
            <div
              key={`face-${credit.role}-${credit.name}-${credit.character ?? ''}`}
              title={`${credit.name} — ${creditRole(credit)}`}
              className="cast-face relative h-[58px] w-[58px] flex-none overflow-hidden rounded-full border-2 border-zinc-950 bg-emerald-300/15 text-[17px] font-extrabold text-emerald-300"
            >
              {profileUrl ? (
                <ImageWithFallback
                  src={profileUrl}
                  alt=""
                  sizes="58px"
                  className="object-cover"
                  fallback={
                    <div className="flex h-full items-center justify-center">
                      {initials(credit.name)}
                    </div>
                  }
                />
              ) : (
                <div className="flex h-full items-center justify-center">
                  {initials(credit.name)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {credits.map((credit) => (
          <li
            key={`${credit.role}-${credit.name}-${credit.character ?? ''}`}
            title={`${credit.name} — ${creditRole(credit)}`}
            className="flex h-[60px] min-w-0 items-center justify-between gap-3 overflow-hidden rounded-2xl border border-zinc-800 bg-white/[0.04] px-4 text-sm transition duration-200 ease-out hover:-translate-y-0.5 hover:border-emerald-300"
          >
            <span className="min-w-0 flex-1 truncate font-semibold text-zinc-100">
              {credit.name}
            </span>
            <span className="min-w-0 max-w-[52%] flex-none truncate text-right text-zinc-400">
              {creditRole(credit)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

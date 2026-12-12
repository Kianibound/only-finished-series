import type { CSSProperties } from 'react';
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
 * Cast & Crew as uniform horizontal cards (approved "calm card"
 * design): 56px photo inside each 76px card, name + role + credit
 * chip, four columns on desktop. Long names/roles truncate with a
 * title tooltip so every card stays exactly the same size; every
 * credit is shown, duplicates included.
 */
export function CreditRail({ credits }: CreditRailProps) {
  if (credits.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="cast-crew-heading">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-1">
        <h2
          id="cast-crew-heading"
          className="text-[23px] font-extrabold tracking-tight"
        >
          Cast &amp; Crew
        </h2>
        <span className="pb-1 text-[13px] font-semibold text-zinc-400">
          {credits.length} credits
        </span>
      </div>

      <ul className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {credits.map((credit, index) => {
          const profileUrl = credit.profilePath
            ? imageUrl(credit.profilePath, 'cast')
            : null;
          const role = creditRole(credit);
          const isCast = credit.role === 'CAST';

          return (
            <li
              key={`${credit.role}-${credit.name}-${credit.character ?? ''}`}
              title={`${credit.name} — ${role}`}
              className="cast-card h-[76px] min-w-0"
              style={{ '--i': Math.min(index, 12) } as CSSProperties}
            >
              <div className="cast-card-inner relative flex h-full items-center gap-3 overflow-hidden rounded-xl border border-zinc-800 bg-white/[0.04] py-2.5 pr-3.5 pl-2.5">
                <div className="cast-photo relative h-14 w-14 flex-none overflow-hidden rounded-[14px] bg-zinc-900 max-[760px]:h-12 max-[760px]:w-12">
                  {profileUrl ? (
                    <ImageWithFallback
                      src={profileUrl}
                      alt=""
                      sizes="56px"
                      className="object-cover"
                      fallback={
                        <div className="cast-initials flex h-full items-center justify-center text-[17px] font-extrabold text-emerald-300">
                          {initials(credit.name)}
                        </div>
                      }
                    />
                  ) : (
                    <div className="cast-initials flex h-full items-center justify-center text-[17px] font-extrabold text-emerald-300">
                      {initials(credit.name)}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-center gap-2">
                    <h3 className="min-w-0 truncate text-[14.5px] font-bold tracking-[-0.01em] text-zinc-100">
                      {credit.name}
                    </h3>
                    <span
                      className={
                        isCast
                          ? 'max-w-[118px] flex-none truncate rounded-full bg-emerald-600 px-[9px] py-[3px] text-[10.5px] leading-[1.5] font-extrabold tracking-[0.05em] text-emerald-950 uppercase'
                          : 'max-w-[118px] flex-none truncate rounded-full border border-zinc-800 px-[9px] py-[3px] text-[10.5px] leading-[1.5] font-extrabold tracking-[0.05em] text-emerald-300 uppercase'
                      }
                    >
                      {isCast ? 'Cast' : 'Crew'}
                    </span>
                  </div>
                  <p className="mt-[3px] truncate text-[13px] text-zinc-400">
                    {role}
                  </p>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

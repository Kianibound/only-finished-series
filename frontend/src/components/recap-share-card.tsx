import type { RecapCardData } from '@/lib/recap-share';
import { getSiteHost } from '@/lib/site-url';
import { Card, Eyebrow } from '@/components/ui';
import { Logo } from '@/components/logo';

interface RecapShareCardProps {
  data: RecapCardData;
  className?: string;
}

export function RecapShareCard({ data, className = '' }: RecapShareCardProps) {
  const avatar = data.avatar || '/avatars/anonymous.webp';
  const siteHost =
    typeof window === 'undefined' ? getSiteHost() : window.location.host;

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-amber-800/40 bg-gradient-to-br from-amber-950/60 via-zinc-900 to-zinc-950 p-5 ${className}`}
    >
      <Eyebrow>Watching recap</Eyebrow>
      <p className="mt-1 text-2xl font-extrabold leading-tight text-zinc-50">
        My {data.periodLabel}
      </p>

      <div className="mt-4 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt=""
          className="h-12 w-12 shrink-0 rounded-full border-2 border-amber-400/60 bg-zinc-800 object-cover"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-100">
            {data.name}
          </p>
          <p className="text-[11px] text-zinc-400">Watching recap</p>
        </div>
        <div className="ml-auto text-right">
          <Logo
            className="justify-end text-zinc-50"
            markClassName="h-6 w-6"
            wordmarkClassName="h-[18px]"
          />
          <p className="mt-1 text-[10px] text-zinc-400">{siteHost}</p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Card tone="warning" padding="none" className="px-3 py-2.5 text-center">
          <p className="text-2xl font-extrabold leading-none text-amber-300">
            {data.seriesCount.toLocaleString('en-US')}
          </p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            series finished
          </p>
        </Card>
        <Card tone="success" padding="none" className="px-3 py-2.5 text-center">
          <p className="text-2xl font-extrabold leading-none text-emerald-300">
            ≈ {data.hours.toLocaleString('en-US')}
          </p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            hours watched
          </p>
        </Card>
      </div>

      <div className="mt-3 space-y-1 text-[11px] text-zinc-400">
        <p>
          <span className="text-zinc-400">Top genre:</span>{' '}
          <span className="font-semibold text-zinc-200">
            {data.genre || '—'}
          </span>
        </p>
        <p>
          <span className="text-zinc-400">Top network:</span>{' '}
          <span className="font-semibold text-zinc-200">
            {data.network || '—'}
          </span>
        </p>
        {data.longestHours !== null ? (
          <p>
            <span className="text-zinc-400">Longest watch:</span>{' '}
            <span className="font-semibold text-zinc-200">
              ≈ {data.longestHours.toLocaleString('en-US')} hours
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
}

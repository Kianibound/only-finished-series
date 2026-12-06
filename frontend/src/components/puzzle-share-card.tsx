import {
  SITE_HOST,
  SITE_NAME,
  SHARE_TITLE,
  type ShareCardData,
} from '@/lib/puzzle-share';
import { Card, Eyebrow } from '@/components/ui';

interface PuzzleShareCardProps {
  data: ShareCardData;
  className?: string;
}

export function PuzzleShareCard({
  data,
  className = '',
}: PuzzleShareCardProps) {
  const name = data.guest ? 'Anonymous' : data.name || 'Puzzle player';
  const avatar = data.guest
    ? '/avatars/anonymous.webp'
    : data.avatar || '/avatars/anonymous.webp';

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-amber-800/40 bg-gradient-to-br from-amber-950/60 via-zinc-900 to-zinc-950 p-5 ${className}`}
    >
      <Eyebrow>Weekly puzzle</Eyebrow>
      <p className="mt-1 text-2xl font-extrabold leading-tight text-zinc-50">
        {SHARE_TITLE}
      </p>

      <div className="mt-4 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt=""
          className="h-12 w-12 shrink-0 rounded-full border-2 border-amber-400/60 bg-zinc-800 object-cover"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-100">{name}</p>
          <p className="text-[11px] text-zinc-500">
            {data.guest ? 'Guest player' : 'Puzzle player'}
          </p>
        </div>
        <div className="ml-auto text-right">
          <p className="text-xs font-bold text-amber-300">{SITE_NAME}</p>
          <p className="text-[10px] text-zinc-500">{SITE_HOST}</p>
        </div>
      </div>

      <div className="mt-4 flex gap-2">
        <Card
          tone="warning"
          padding="none"
          className="flex-1 px-3 py-2.5 text-center"
        >
          <p className="text-2xl font-extrabold leading-none text-amber-300">
            {data.points}
          </p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            points · Puzzle #{data.puzzleNumber}
          </p>
        </Card>
        {!data.guest && data.total !== null ? (
          <Card padding="none" className="flex-1 px-3 py-2.5 text-center">
            <p className="text-2xl font-extrabold leading-none text-zinc-100">
              {data.total.toLocaleString('en-US')}
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
              total puzzle points
            </p>
          </Card>
        ) : null}
      </div>

      {!data.guest && data.watchedHours !== null ? (
        <p className="mt-3 text-[11px] text-zinc-500">
          I&apos;ve watched ≈ {data.watchedHours.toLocaleString('en-US')} hours
          so far
        </p>
      ) : null}
    </div>
  );
}

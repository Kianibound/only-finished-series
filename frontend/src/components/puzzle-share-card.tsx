import {
  SITE_HOST,
  SITE_NAME,
  shareHeadline,
  type ShareCardData,
} from '@/lib/puzzle-share';
import { Card, Eyebrow } from '@/components/ui';

interface PuzzleShareCardProps {
  data: ShareCardData;
  className?: string;
}

const TOTAL_GUESSES = 5;

function GuessPath({ solvedOn }: { solvedOn: number | null }) {
  return (
    <div
      className="flex items-center"
      role="img"
      aria-label={
        solvedOn === null
          ? 'All 5 guesses missed'
          : `Solved on guess ${solvedOn} of 5`
      }
    >
      {Array.from({ length: TOTAL_GUESSES }, (_, index) => {
        const guess = index + 1;
        const isSolved = solvedOn !== null && guess === solvedOn;
        const isMissed = solvedOn === null || guess < solvedOn;
        const connectorDone = solvedOn !== null && guess < solvedOn;

        return (
          <div key={guess} className="flex flex-1 items-center last:flex-none">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                isSolved
                  ? 'bg-emerald-500 text-white'
                  : isMissed
                    ? 'bg-zinc-800 text-red-300'
                    : 'border border-zinc-700 text-zinc-500'
              }`}
            >
              {isSolved ? (
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={3}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              ) : isMissed ? (
                '×'
              ) : (
                guess
              )}
            </span>
            {guess < TOTAL_GUESSES ? (
              <span
                className={`h-0.5 flex-1 ${
                  connectorDone ? 'bg-emerald-500/70' : 'bg-zinc-800'
                }`}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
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
        {shareHeadline(data.solvedOn)}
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
      </div>

      <div className="mt-4">
        <GuessPath solvedOn={data.solvedOn} />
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

      <div className="mt-4 border-t border-zinc-800 pt-3">
        <p className="text-xs font-bold text-amber-300">{SITE_NAME}</p>
        <p className="text-[10px] text-zinc-500">{SITE_HOST}</p>
        <p className="mt-1 text-xs font-medium text-zinc-300">
          Can you crack it? Play this week&apos;s puzzle.
        </p>
      </div>
    </div>
  );
}

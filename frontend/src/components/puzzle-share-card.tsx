import {
  SITE_HOST,
  guessTrail,
  shareHeadline,
  type ShareCardData,
} from '@/lib/puzzle-share';

interface PuzzleShareCardProps {
  data: ShareCardData;
  className?: string;
}

const TOTAL_GUESSES = 5;
const CIRCLE = 40;
const ROW_GAP = 12;
const STEP = CIRCLE + ROW_GAP;

function GuessTrail({ solvedOn }: { solvedOn: number | null }) {
  const rows = guessTrail(solvedOn);
  const lastSolid = solvedOn !== null ? solvedOn - 1 : TOTAL_GUESSES - 1;
  const solidHeight = lastSolid * STEP;
  const dashedHeight =
    solvedOn !== null && solvedOn < TOTAL_GUESSES
      ? (TOTAL_GUESSES - solvedOn) * STEP
      : 0;

  return (
    <div
      className="relative flex flex-col gap-3"
      role="img"
      aria-label={
        solvedOn === null
          ? 'All 5 guesses missed'
          : `Solved on guess ${solvedOn} of 5`
      }
    >
      {solidHeight > 0 ? (
        <span
          aria-hidden="true"
          className="absolute w-0.5 bg-zinc-800"
          style={{ left: CIRCLE / 2 - 1, top: CIRCLE / 2, height: solidHeight }}
        />
      ) : null}
      {dashedHeight > 0 && solvedOn !== null ? (
        <span
          aria-hidden="true"
          className="absolute w-0 border-l-2 border-dashed border-zinc-700"
          style={{
            left: CIRCLE / 2 - 1,
            top: CIRCLE / 2 + (solvedOn - 1) * STEP,
            height: dashedHeight,
          }}
        />
      ) : null}
      {rows.map((row) => (
        <div key={row.guess} className="flex items-center gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
              row.kind === 'solved'
                ? 'bg-emerald-500 text-emerald-950 shadow-[0_0_0_6px_rgba(135,169,149,0.2)]'
                : row.kind === 'missed'
                  ? 'bg-zinc-800 text-zinc-400'
                  : 'border-2 border-dashed border-zinc-700 text-zinc-600'
            }`}
          >
            {row.kind === 'solved' ? (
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
            ) : (
              row.guess
            )}
          </span>
          <p className="text-sm leading-snug">
            <span
              className={`font-bold ${
                row.kind === 'solved'
                  ? 'text-zinc-50'
                  : row.kind === 'missed'
                    ? 'text-zinc-400'
                    : 'text-zinc-600'
              }`}
            >
              {`Guess ${row.guess}`}
            </span>
            <span
              className={
                row.kind === 'solved'
                  ? 'font-bold text-emerald-400'
                  : row.kind === 'missed'
                    ? 'text-zinc-400'
                    : 'text-zinc-600'
              }
            >
              {` — ${row.description}`}
            </span>
          </p>
        </div>
      ))}
    </div>
  );
}

export function PuzzleShareCard({
  data,
  className = '',
}: PuzzleShareCardProps) {
  const name = data.guest ? 'Anonymous' : data.name || 'Puzzle player';
  const displayName = data.guest ? name : data.name ? `@${data.name}` : name;
  const avatar = data.guest
    ? '/avatars/anonymous.webp'
    : data.avatar || '/avatars/anonymous.webp';

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-zinc-800 bg-[#0a0a0a] p-5 ${className}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.svg"
            alt="Only Finished Series"
            className="h-11 w-11 shrink-0"
          />
          <p className="truncate text-lg font-bold tracking-wide text-zinc-50">
            ONLY <span className="text-amber-400">FINISHED</span> SERIES
          </p>
        </div>
        <span className="shrink-0 rounded-full border-2 border-zinc-700 px-3 py-1 text-xs font-bold tracking-wide text-zinc-50">
          WEEK {data.puzzleNumber}
        </span>
      </div>

      <div className="mt-5 flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={avatar}
          alt=""
          className="h-12 w-12 shrink-0 rounded-full border-2 border-amber-400/60 bg-zinc-800 object-cover"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-zinc-100">
            {displayName}
          </p>
          <p className="text-[11px] text-zinc-400">
            {data.guest ? 'Guest player' : 'Puzzle player'} · Week{' '}
            {data.puzzleNumber}
          </p>
        </div>
      </div>

      <p className="mt-4 text-xl font-extrabold leading-tight text-zinc-50">
        {shareHeadline(data.solvedOn)}
      </p>

      <div className="mt-4">
        <GuessTrail solvedOn={data.solvedOn} />
      </div>

      <div className="mt-5 flex gap-3">
        <div className="flex-1 rounded-xl bg-zinc-900 px-3 py-2.5 text-center">
          <p className="text-2xl font-extrabold leading-none text-amber-300">
            {data.points}
          </p>
          <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
            This week
          </p>
        </div>
        {!data.guest && data.total !== null ? (
          <div className="flex-1 rounded-xl bg-zinc-900 px-3 py-2.5 text-center">
            <p className="text-2xl font-extrabold leading-none text-zinc-100">
              {data.total.toLocaleString('en-US')}
            </p>
            <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-zinc-400">
              Total score
            </p>
          </div>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-amber-400 px-4 py-3">
        <p className="flex-1 text-sm font-bold leading-snug text-black">
          Follow my trail — or beat it. Play the puzzle
        </p>
        <span className="shrink-0 rounded-full bg-black px-3 py-1 text-xs font-bold text-amber-400">
          {SITE_HOST}
        </span>
      </div>
    </div>
  );
}

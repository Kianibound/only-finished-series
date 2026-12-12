import type { SeasonDetail } from '@/lib/series-api';
import { MutedText } from '@/components/ui';

interface SeasonListProps {
  seasons: SeasonDetail[];
}

function formatDate(value: string | null): string {
  if (!value) {
    return 'Air date unknown';
  }

  return new Date(value).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

export function SeasonList({ seasons }: SeasonListProps) {
  if (seasons.length === 0) {
    return <p className="text-sm text-zinc-400">No season data available.</p>;
  }

  return (
    <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3">
      {seasons.map((season) => (
        <div
          key={season.seasonNumber}
          className="flex h-full flex-col gap-1 rounded-xl border border-zinc-800 bg-white/[0.04] px-4 py-3.5 transition duration-200 ease-out hover:-translate-y-0.5 hover:border-emerald-300"
        >
          <div className="flex items-baseline gap-2">
            <span className="text-[19px] font-black leading-none text-emerald-300">
              {season.seasonNumber}
            </span>
            <p className="truncate text-sm font-semibold text-zinc-100">
              Season {season.seasonNumber}
            </p>
          </div>
          <MutedText as="span" className="whitespace-nowrap">
            {season.episodeCount}{' '}
            {season.episodeCount === 1 ? 'episode' : 'episodes'}
          </MutedText>
          <MutedText size="xs">{formatDate(season.airDate)}</MutedText>
        </div>
      ))}
    </div>
  );
}

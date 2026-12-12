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
    <div>
      {seasons.map((season) => (
        <div
          key={season.seasonNumber}
          className="mb-2.5 flex items-center gap-4 rounded-xl border border-zinc-800 bg-white/[0.04] px-[17px] py-3.5 transition duration-200 ease-out last:mb-0 hover:translate-x-1 hover:border-emerald-300"
        >
          <span className="min-w-8 text-[19px] font-black text-emerald-300">
            {season.seasonNumber}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-100">
              Season {season.seasonNumber}
            </p>
            <MutedText size="xs">{formatDate(season.airDate)}</MutedText>
          </div>
          <MutedText as="span" className="ml-auto whitespace-nowrap">
            {season.episodeCount}{' '}
            {season.episodeCount === 1 ? 'episode' : 'episodes'}
          </MutedText>
        </div>
      ))}
    </div>
  );
}

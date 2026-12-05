import type { SeasonDetail } from '@/lib/series-api';
import { Card, MutedText } from '@/components/ui';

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
    return <p className="text-sm text-zinc-500">No season data available.</p>;
  }

  return (
    <Card padding="none" className="divide-y divide-zinc-800">
      {seasons.map((season) => (
        <div
          key={season.seasonNumber}
          className="flex items-center justify-between gap-4 px-4 py-3"
        >
          <div>
            <p className="text-sm font-medium text-zinc-200">
              Season {season.seasonNumber}
            </p>
            <MutedText size="xs">
              {formatDate(season.airDate)}
            </MutedText>
          </div>
          <MutedText as="span">
            {season.episodeCount}{' '}
            {season.episodeCount === 1 ? 'episode' : 'episodes'}
          </MutedText>
        </div>
      ))}
    </Card>
  );
}

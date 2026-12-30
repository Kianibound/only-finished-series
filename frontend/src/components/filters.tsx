'use client';

import type { Genre } from '@/lib/series-api';
import { TOP_NETWORKS } from '@/lib/top-networks';
import { Button, Dropdown } from '@/components/ui';
import type { DropdownOption } from '@/components/ui';

interface FiltersProps {
  genre: string;
  network: string;
  type: string;
  year: string;
  minRating: string;
  sort: string;
  genres: Genre[];
  onGenreChange: (value: string) => void;
  onNetworkChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onYearChange: (value: string) => void;
  onMinRatingChange: (value: string) => void;
  onSortChange: (value: string) => void;
  onReset: () => void;
  onFind?: () => void;
}

export function Filters({
  genre,
  network,
  type,
  year,
  minRating,
  sort,
  genres,
  onGenreChange,
  onNetworkChange,
  onTypeChange,
  onYearChange,
  onMinRatingChange,
  onSortChange,
  onReset,
  onFind,
}: FiltersProps) {
  const currentYear = new Date().getFullYear();
  const years = Array.from(
    { length: currentYear - 1949 },
    (_, index) => currentYear - index,
  );

  // Same options, values, and order as the native selects they replace
  // (ticket 132): Anime sits before Animation when Animation exists, and is
  // appended at the end when it does not.
  const genreOptions: DropdownOption[] = [{ value: '', label: 'All genres' }];
  for (const item of genres) {
    if (item.slug === 'animation') {
      genreOptions.push({ value: 'anime', label: 'Anime' });
      genreOptions.push({ value: item.slug, label: item.name });
    } else {
      genreOptions.push({ value: item.slug, label: item.name });
    }
  }
  if (!genres.some((item) => item.slug === 'animation')) {
    genreOptions.push({ value: 'anime', label: 'Anime' });
  }

  const networkOptions: DropdownOption[] = [
    { value: '', label: 'All networks' },
    ...TOP_NETWORKS.map((item) => ({ value: item.slug, label: item.name })),
  ];

  const typeOptions: DropdownOption[] = [
    { value: '', label: 'All types' },
    { value: 'SERIES', label: 'Series' },
    { value: 'MINISERIES', label: 'Miniseries' },
  ];

  const yearOptions: DropdownOption[] = [
    { value: '', label: 'Any year' },
    ...years.map((item) => ({ value: String(item), label: String(item) })),
  ];

  const minRatingOptions: DropdownOption[] = [
    { value: '', label: 'Any rating' },
    { value: '5', label: '5+' },
    { value: '6', label: '6+' },
    { value: '7', label: '7+' },
    { value: '7.5', label: '7.5+' },
    { value: '8', label: '8+' },
    { value: '9', label: '9+' },
  ];

  const sortOptions: DropdownOption[] = [
    { value: 'popular', label: 'Most popular' },
    { value: 'rating', label: 'Highest rated' },
    { value: 'rating-asc', label: 'Lowest rated' },
    { value: 'newest', label: 'Newest' },
    { value: 'oldest', label: 'Oldest' },
  ];

  return (
    <section className="relative z-40 rounded-[22px] border border-white/10 bg-[rgba(20,24,23,0.88)] p-5 focus-within:z-50">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <div className="block">
          <span className="mb-1.5 block text-xs font-semibold text-zinc-400">
            Genre
          </span>
          <Dropdown
            label="Genre"
            value={genre}
            options={genreOptions}
            onChange={onGenreChange}
          />
        </div>

        <div className="block">
          <span className="mb-1.5 block text-xs font-semibold text-zinc-400">
            Network
          </span>
          <Dropdown
            label="Network"
            value={network}
            options={networkOptions}
            onChange={onNetworkChange}
          />
        </div>

        <div className="block">
          <span className="mb-1.5 block text-xs font-semibold text-zinc-400">
            Type
          </span>
          <Dropdown
            label="Type"
            value={type}
            options={typeOptions}
            onChange={onTypeChange}
          />
        </div>

        <div className="block">
          <span className="mb-1.5 block text-xs font-semibold text-zinc-400">
            First air year
          </span>
          <Dropdown
            label="First air year"
            value={year}
            options={yearOptions}
            onChange={onYearChange}
          />
        </div>

        <div className="block">
          <span className="mb-1.5 block text-xs font-semibold text-zinc-400">
            Min rating
          </span>
          <Dropdown
            label="Min rating"
            value={minRating}
            options={minRatingOptions}
            onChange={onMinRatingChange}
          />
        </div>

        <div className="block">
          <span className="mb-1.5 block text-xs font-semibold text-zinc-400">
            Sort
          </span>
          <Dropdown
            label="Sort"
            value={sort}
            options={sortOptions}
            onChange={onSortChange}
          />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {onFind ? (
          <Button variant="primary" size="md" type="button" onClick={onFind}>
            Find series
          </Button>
        ) : (
          <span />
        )}
        <Button variant="warning" size="sm" type="button" onClick={onReset}>
          Reset filters
        </Button>
      </div>
    </section>
  );
}

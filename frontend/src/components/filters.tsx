'use client';

import { Fragment } from 'react';
import type { Genre } from '@/lib/series-api';
import { TOP_NETWORKS } from '@/lib/top-networks';
import { Button, Select } from '@/components/ui';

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

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Genre</span>
          <Select
            value={genre}
            onChange={(event) => onGenreChange(event.target.value)}
          >
            <option value="">All genres</option>
            {genres.map((item) =>
              item.slug === 'animation' ? (
                <Fragment key="anime-animation">
                  <option value="anime">Anime</option>
                  <option value={item.slug}>{item.name}</option>
                </Fragment>
              ) : (
                <option key={item.slug} value={item.slug}>
                  {item.name}
                </option>
              ),
            )}
            {genres.some((item) => item.slug === 'animation') ? null : (
              <option value="anime">Anime</option>
            )}
          </Select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Network</span>
          <Select
            value={network}
            onChange={(event) => onNetworkChange(event.target.value)}
          >
            <option value="">All networks</option>
            {TOP_NETWORKS.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </Select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Type</span>
          <Select
            value={type}
            onChange={(event) => onTypeChange(event.target.value)}
          >
            <option value="">All types</option>
            <option value="SERIES">Series</option>
            <option value="MINISERIES">Miniseries</option>
          </Select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">
            First air year
          </span>
          <Select
            value={year}
            onChange={(event) => onYearChange(event.target.value)}
          >
            <option value="">Any year</option>
            {years.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </Select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Min rating</span>
          <Select
            value={minRating}
            onChange={(event) => onMinRatingChange(event.target.value)}
          >
            <option value="">Any rating</option>
            <option value="5">5+</option>
            <option value="6">6+</option>
            <option value="7">7+</option>
            <option value="8">8+</option>
            <option value="9">9+</option>
          </Select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Sort</span>
          <Select
            value={sort}
            onChange={(event) => onSortChange(event.target.value)}
          >
            <option value="popular">Most popular</option>
            <option value="rating">Highest rated</option>
            <option value="rating-asc">Lowest rated</option>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </Select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {onFind ? (
          <Button variant="primary" size="md"
            type="button"
            onClick={onFind}
          >
            Find series
          </Button>
        ) : (
          <span />
        )}
        <Button variant="warning" size="sm"
          type="button"
          onClick={onReset}
        >
          Reset filters
        </Button>
      </div>
    </section>
  );
}

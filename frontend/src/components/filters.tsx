'use client';

import { Fragment } from 'react';
import type { Genre } from '@/lib/series-api';
import { TOP_NETWORKS } from '@/lib/top-networks';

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

const selectClass =
  'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500';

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
          <select
            value={genre}
            onChange={(event) => onGenreChange(event.target.value)}
            className={selectClass}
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
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Network</span>
          <select
            value={network}
            onChange={(event) => onNetworkChange(event.target.value)}
            className={selectClass}
          >
            <option value="">All networks</option>
            {TOP_NETWORKS.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Type</span>
          <select
            value={type}
            onChange={(event) => onTypeChange(event.target.value)}
            className={selectClass}
          >
            <option value="">All types</option>
            <option value="SERIES">Series</option>
            <option value="MINISERIES">Miniseries</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">
            First air year
          </span>
          <select
            value={year}
            onChange={(event) => onYearChange(event.target.value)}
            className={selectClass}
          >
            <option value="">Any year</option>
            {years.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Min rating</span>
          <select
            value={minRating}
            onChange={(event) => onMinRatingChange(event.target.value)}
            className={selectClass}
          >
            <option value="">Any rating</option>
            <option value="5">5+</option>
            <option value="6">6+</option>
            <option value="7">7+</option>
            <option value="8">8+</option>
            <option value="9">9+</option>
          </select>
        </label>

        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Sort</span>
          <select
            value={sort}
            onChange={(event) => onSortChange(event.target.value)}
            className={selectClass}
          >
            <option value="popular">Most popular</option>
            <option value="rating">Highest rated</option>
            <option value="rating-asc">Lowest rated</option>
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        {onFind ? (
          <button
            type="button"
            onClick={onFind}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
          >
            Find series
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          onClick={onReset}
          className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400"
        >
          Reset filters
        </button>
      </div>
    </section>
  );
}

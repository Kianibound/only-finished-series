'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Genre, Network } from '@/lib/series-api';

interface FiltersProps {
  defaultQ: string;
  genre: string;
  network: string;
  type: string;
  year: string;
  minRating: string;
  sort: string;
  genres: Genre[];
  networks: Network[];
  onSearch: (value: string) => void;
  onGenreChange: (value: string) => void;
  onNetworkChange: (value: string) => void;
  onTypeChange: (value: string) => void;
  onYearChange: (value: string) => void;
  onMinRatingChange: (value: string) => void;
  onSortChange: (value: string) => void;
  onReset: () => void;
}

const selectClass =
  'w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-500';

export function Filters({
  defaultQ,
  genre,
  network,
  type,
  year,
  minRating,
  sort,
  genres,
  networks,
  onSearch,
  onGenreChange,
  onNetworkChange,
  onTypeChange,
  onYearChange,
  onMinRatingChange,
  onSortChange,
  onReset,
}: FiltersProps) {
  const [q, setQ] = useState(defaultQ);
  const currentYear = new Date().getFullYear();
  const years = Array.from(
    { length: currentYear - 1949 },
    (_, index) => currentYear - index,
  );

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/40 p-4">
      <form
        className="flex flex-col gap-3 sm:flex-row"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          onSearch(q);
        }}
      >
        <label className="flex-1">
          <span className="sr-only">Search series</span>
          <input
            type="search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Search by title…"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-emerald-500"
          />
        </label>
        <button
          type="submit"
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-500"
        >
          Search
        </button>
      </form>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        <label className="block">
          <span className="mb-1 block text-xs text-zinc-400">Genre</span>
          <select
            value={genre}
            onChange={(event) => onGenreChange(event.target.value)}
            className={selectClass}
          >
            <option value="">All genres</option>
            {genres.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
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
            {networks.map((item) => (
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
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
          </select>
        </label>
      </div>

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={onReset}
          className="text-xs text-zinc-400 underline-offset-4 transition hover:text-zinc-200 hover:underline"
        >
          Reset filters
        </button>
      </div>
    </section>
  );
}

'use client';

import { useRouter } from 'next/navigation';
import {
  imageUrl,
  preloadSeriesArtwork,
  seriesArtworkPreloadProps,
} from '@/lib/images';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ImageWithFallback } from '@/components/image-with-fallback';
import { fetchSeries, type SeriesSummary } from '@/lib/series-api';
import {
  navigateWithTransition,
  transitionOrigin,
} from '@/lib/page-transition';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';
import { MutedText } from '@/components/ui';
import { useAnchoredMenu } from '@/components/ui/anchored-menu';

interface SearchBoxProps {
  initialQuery?: string;
  onSearch: (query: string) => void;
  className?: string;
}

function MagnifierIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function FilmIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" />
    </svg>
  );
}

export function SearchBox({
  initialQuery = '',
  onSearch,
  className = '',
}: SearchBoxProps) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<SeriesSummary[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [userTyping, setUserTyping] = useState(false);
  const requestToken = useRef(0);
  const [placeholderIndex, setPlaceholderIndex] = useState(0);

  useEffect(() => {
    if (value) {
      return undefined;
    }

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        setPlaceholderIndex((current) => current + 1);
      }
    }, 3500);

    return () => clearInterval(timer);
  }, [value]);

  const placeholderExamples = [
    'Search series…',
    'Try “Breaking Bad”…',
    'Try “Chernobyl”…',
    'Try “Dark”…',
  ];
  const placeholder =
    placeholderExamples[placeholderIndex % placeholderExamples.length];
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const showSuggestions =
    open && value.trim().length >= 2 && suggestions.length > 0;
  // Suggestions render in a body portal (fixed, clamped, flipped) so
  // no ancestor stacking context or overflow can cover them.
  const { menuRef, style: menuStyle } = useAnchoredMenu<HTMLUListElement>(
    showSuggestions,
    wrapperRef,
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (
        wrapperRef.current?.contains(event.target as Node) ||
        menuRef.current?.contains(event.target as Node)
      ) {
        return;
      }

      requestToken.current += 1;
      setValue('');
      setSuggestions([]);
      setOpen(false);
      setActiveIndex(-1);
    }

    document.addEventListener('pointerdown', handlePointerDown);

    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open, menuRef]);

  useEffect(() => {
    // Suggestions must only appear in response to the user typing. A remount
    // with an initial query (e.g. after pressing Enter navigates to /?q=…)
    // must not fetch or open the dropdown on its own.
    if (!userTyping) {
      return;
    }

    const query = value.trim();

    if (query.length < 2) {
      return;
    }

    const token = requestToken.current + 1;
    requestToken.current = token;

    const timer = setTimeout(() => {
      fetchSeries({ q: query, limit: 8 })
        .then((result) => {
          if (requestToken.current !== token) {
            return;
          }

          setSuggestions(result.items);
          setActiveIndex(-1);
          setOpen(result.items.length > 0);
        })
        .catch(() => {
          if (requestToken.current === token) {
            setSuggestions([]);
            setOpen(false);
          }
        });
    }, 300);

    return () => clearTimeout(timer);
  }, [value, userTyping]);

  function submit(query = value) {
    setOpen(false);
    setActiveIndex(-1);
    onSearch(query.trim());
  }

  function clear() {
    setValue('');
    setSuggestions([]);
    setOpen(false);
    onSearch('');
  }

  function pickSuggestion(
    series: SeriesSummary,
    event?: { clientX: number; clientY: number },
  ) {
    setOpen(false);
    const href = `/series/${buildSeriesSlugFromSeries(
      series.originalTitle,
      series.title,
      series.tmdbId,
    )}`;
    preloadSeriesArtwork(series);
    navigateWithTransition(
      {
        href,
        title: series.title,
        backdropPath: series.backdropPath,
        ...(event ? transitionOrigin(event) : { originX: 50, originY: 50 }),
      },
      () => router.push(href),
    );
  }

  return (
    <div ref={wrapperRef} className={`group relative ${className}`}>
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="flex items-center rounded-full border border-white/10 bg-white/[0.06] transition-[border-color,box-shadow,background-color] duration-300 focus-within:border-emerald-300 focus-within:bg-white/[0.09]"
      >
        <input
          id="site-search"
          name="q"
          autoComplete="off"
          type="text"
          value={value}
          onChange={(event) => {
            const next = event.target.value;
            setValue(next);
            setUserTyping(true);

            if (next.trim().length < 2) {
              requestToken.current += 1;
              setSuggestions([]);
              setOpen(false);
              setActiveIndex(-1);
            }
          }}
          onFocus={() => {
            if (suggestions.length > 0) {
              setOpen(true);
            }
          }}
          onBlur={() => {
            requestToken.current += 1;
            setOpen(false);
            setActiveIndex(-1);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              requestToken.current += 1;
              setOpen(false);
              setActiveIndex(-1);
            } else if (event.key === 'ArrowDown' && open) {
              event.preventDefault();
              setActiveIndex((current) =>
                Math.min(current + 1, suggestions.length - 1),
              );
            } else if (event.key === 'ArrowUp' && open) {
              event.preventDefault();
              setActiveIndex((current) => Math.max(current - 1, -1));
            } else if (
              event.key === 'Enter' &&
              open &&
              activeIndex >= 0 &&
              suggestions[activeIndex]
            ) {
              event.preventDefault();
              pickSuggestion(suggestions[activeIndex]);
            }
          }}
          placeholder={placeholder}
          aria-label="Search series"
          className="min-w-0 flex-1 bg-transparent py-2.5 pl-5 pr-3 text-sm text-zinc-100 outline-none placeholder:text-zinc-400"
        />

        {value ? (
          <button
            type="button"
            onClick={clear}
            aria-label="Clear search"
            className="flex cursor-pointer items-center self-stretch px-2 text-zinc-500 transition hover:text-zinc-200"
          >
            ×
          </button>
        ) : null}

        <button
          type="submit"
          aria-label="Search"
          className="mr-1 cursor-pointer rounded-full px-3 py-2 text-emerald-100/80 transition duration-300 hover:text-white group-focus-within:-rotate-12 group-focus-within:scale-110 group-focus-within:text-emerald-300"
        >
          <MagnifierIcon />
        </button>
      </form>

      {showSuggestions
        ? createPortal(
            <ul
              ref={menuRef}
              style={menuStyle}
              className="thin-scroll overflow-auto rounded-2xl border border-white/10 bg-[rgba(20,24,23,0.96)] p-1.5 shadow-[0_24px_50px_rgba(0,0,0,0.5)]"
            >
              {suggestions.map((series, index) => (
                <li key={series.tmdbId}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    {...seriesArtworkPreloadProps(series)}
                    onClick={(event) => pickSuggestion(series, event)}
                    style={{ animationDelay: `${Math.min(index, 7) * 40}ms` }}
                    className={`suggest-item flex w-full cursor-pointer items-center gap-3 rounded-[11px] px-2.5 py-2 text-left text-sm transition ${
                      index === activeIndex
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-200 hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="relative h-[60px] w-10 shrink-0 overflow-hidden rounded bg-zinc-800">
                      {series.posterPath ? (
                        <ImageWithFallback
                          src={imageUrl(series.posterPath, 'thumb') ?? ''}
                          alt=""
                          sizes="40px"
                          className="object-cover"
                          fallback={
                            <span className="flex h-full w-full items-center justify-center text-zinc-600">
                              <FilmIcon />
                            </span>
                          }
                        />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-zinc-600">
                          <FilmIcon />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      {series.title}
                    </span>
                    <MutedText size="xs" as="span" className="shrink-0">
                      {series.firstAirYear ?? '—'}
                    </MutedText>
                  </button>
                </li>
              ))}
            </ul>,
            document.body,
          )
        : null}
    </div>
  );
}

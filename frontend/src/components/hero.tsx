'use client';

import Image from 'next/image';
import {
  imageUrl,
  preloadBackdrop,
  preloadSeriesArtwork,
  seriesArtworkPreloadProps,
} from '@/lib/images';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { MouseEvent } from 'react';
import { RetryingImage } from '@/components/retrying-image';
import { RandomSeriesButton } from '@/components/random-series-button';
import {
  navigateWithTransition,
  transitionOrigin,
} from '@/lib/page-transition';
import { type SeriesSummary } from '@/lib/series-api';
import { buildSeriesSlugFromSeries } from '@/lib/series-slug';

interface HeroProps {
  /** Top-rated finished series whose backdrops rotate behind the panel. */
  featured: SeriesSummary[];
  genre?: string;
  type?: string;
  minRating?: string;
}

const ROTATE_MS = 6000;

/**
 * Ambient Theater hero: rotating full-bleed series backdrops (crossfade +
 * slow Ken Burns drift) behind a creative glass panel. The caption bar
 * names the current backdrop; title and progress segments are real buttons
 * that open that series through the spotlight transition.
 */
export function Hero({ featured, genre, type, minRating }: HeroProps) {
  const router = useRouter();
  const slides = featured.filter((series) => series.backdropPath !== null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [cycle, setCycle] = useState(0);

  const activeIndex = slides.length > 0 ? index % slides.length : 0;
  const active = slides[activeIndex] ?? null;

  // Backdrops that have finished loading. Rotation only advances to a
  // slide that is ready, so a slow connection never crossfades into a
  // blank/black hero: the current backdrop simply stays longer.
  const loadedRef = useRef<Set<number>>(new Set());
  const [tabVisible, setTabVisible] = useState(true);
  const [heroVisible, setHeroVisible] = useState(true);
  const sectionRef = useRef<HTMLElement | null>(null);

  // Pause rotation + drift when the hero is scrolled offscreen: a
  // continuously animating full-bleed image keeps Chrome repainting
  // even while the user reads rails far below.
  useEffect(() => {
    const node = sectionRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(
      (entries) => setHeroVisible(entries[0]?.isIntersecting ?? true),
      { threshold: 0.05 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function onVisibility() {
      setTabVisible(document.visibilityState === 'visible');
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  // Warm the next backdrop while the current one is on screen.
  useEffect(() => {
    if (slides.length > 1) {
      preloadBackdrop(slides[(activeIndex + 1) % slides.length].backdropPath);
    }
  }, [activeIndex, slides]);

  useEffect(() => {
    if (paused || !tabVisible || !heroVisible || slides.length < 2) {
      return undefined;
    }

    let timer: ReturnType<typeof setTimeout>;
    const startedAt = Date.now();
    const tick = () => {
      const next = (activeIndex + 1) % slides.length;
      const waited = Date.now() - startedAt;
      if (loadedRef.current.has(next) || waited > ROTATE_MS * 4) {
        setIndex((current) => current + 1);
        setCycle((current) => current + 1);
        return;
      }
      // Next backdrop not ready yet: keep showing the current one and
      // check again shortly instead of fading to nothing.
      timer = setTimeout(tick, 400);
    };
    timer = setTimeout(tick, ROTATE_MS);

    return () => clearTimeout(timer);
  }, [activeIndex, cycle, paused, tabVisible, heroVisible, slides.length]);

  function goToSlide(next: number) {
    setIndex(next);
    setCycle((current) => current + 1);
  }

  function openSeries(series: SeriesSummary, event: MouseEvent) {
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
        ...transitionOrigin(event),
      },
      () => router.push(href),
    );
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby="hero-heading"
      className="relative flex min-h-[560px] items-center overflow-hidden border-b border-white/10"
    >
      {slides.length > 0 ? (
        slides.map((series, slideIndex) => {
          // Only mount the previous, current, and next slides: mounting
          // every backdrop would download them all up front and starve
          // the one actually on screen on slow connections.
          const distance = Math.min(
            Math.abs(slideIndex - activeIndex),
            slides.length - Math.abs(slideIndex - activeIndex),
          );
          if (distance > 1) {
            return null;
          }
          return (
            <RetryingImage
              key={series.tmdbId}
              src={imageUrl(series.backdropPath, 'backdrop') ?? '/hero.jpg'}
              alt=""
              fill
              priority={slideIndex === 0}
              eager={slideIndex === 0}
              fetchPriority={slideIndex === activeIndex ? 'high' : 'low'}
              sizes="100vw"
              fadeIn={false}
              onLoad={() => loadedRef.current.add(slideIndex)}
              onFailed={() => loadedRef.current.add(slideIndex)}
              style={{
                animationPlayState:
                  heroVisible && tabVisible ? 'running' : 'paused',
              }}
              className={`hero-slide object-cover object-[center_30%] ${
                slideIndex === activeIndex ? 'hero-slide-active' : ''
              }`}
            />
          );
        })
      ) : (
        <Image
          decoding="async"
          src="/hero.jpg"
          alt="Backdrops from finished series"
          fill
          priority
          sizes="100vw"
          className="hero-ken-burns object-cover object-center"
        />
      )}
      <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(5,8,11,0.88)_0%,rgba(5,8,11,0.55)_46%,rgba(5,8,11,0.08)_78%),linear-gradient(0deg,#09090b_0%,transparent_34%)]" />

      <div className="relative mx-auto w-full max-w-7xl px-4 py-16">
        <div className="relative max-w-[600px] rounded-[28px] rounded-bl-md border border-emerald-300/25 bg-[rgba(18,22,21,0.82)] p-8 shadow-[0_30px_70px_rgba(0,0,0,0.5)] sm:p-9">
          <span
            aria-hidden="true"
            className="absolute bottom-6 left-0 top-6 w-[3px] rounded-full bg-gradient-to-b from-transparent via-emerald-400 to-transparent"
          />
          <p className="mb-2.5 text-xs font-bold uppercase tracking-[0.14em] text-emerald-300">
            Finished Series
          </p>
          <h1
            id="hero-heading"
            className="text-4xl font-bold leading-[1.04] tracking-tight sm:text-6xl"
          >
            Only finished series
          </h1>
          <p className="mb-6 mt-4 text-base leading-relaxed text-zinc-100 sm:text-lg">
            Every show here has ended. No waiting for a next season, no
            cancelled-on-a-cliffhanger surprises.
          </p>
          {/* Hero suggestion is always a strong pick: worthScore
              strictly above 7.5, on top of any active filters. */}
          <RandomSeriesButton
            genre={genre}
            type={type}
            minRating={minRating}
            aboveRating={7.5}
          />
        </div>
      </div>

      {active ? (
        <div
          className={`absolute bottom-5 right-4 z-[3] flex max-w-[calc(100%-2rem)] items-center gap-3.5 rounded-full border border-white/10 bg-[rgba(14,17,16,0.78)] py-2 pl-4 pr-2.5 text-zinc-100 sm:right-6 ${
            paused || !heroVisible || !tabVisible ? 'hero-seg-paused' : ''
          }`}
        >
          <button
            type="button"
            onClick={(event) => openSeries(active, event)}
            {...seriesArtworkPreloadProps(active)}
            aria-label={`Open ${active.title}`}
            className="max-w-[34vw] truncate whitespace-nowrap rounded-lg px-1 py-1 text-sm font-bold leading-tight text-white transition hover:text-emerald-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:max-w-none"
          >
            {active.title}
          </button>
          <div className="flex flex-none items-center gap-1.5">
            {slides.map((series, slideIndex) => (
              <button
                key={series.tmdbId}
                type="button"
                onClick={() => goToSlide(slideIndex)}
                aria-label={`Show ${series.title} backdrop`}
                aria-current={slideIndex === activeIndex}
                className="flex h-[26px] w-[26px] items-center rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 sm:w-9"
              >
                <span className="block h-1 w-full overflow-hidden rounded bg-white/30">
                  {slideIndex < activeIndex ? (
                    <span className="block h-full w-full rounded bg-emerald-300" />
                  ) : slideIndex === activeIndex ? (
                    <span
                      key={cycle}
                      className="hero-seg-fill block h-full w-full rounded bg-emerald-300"
                    />
                  ) : null}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPaused((current) => !current)}
            aria-label={
              paused ? 'Resume backdrop rotation' : 'Pause backdrop rotation'
            }
            aria-pressed={paused}
            className="flex h-[34px] w-[34px] flex-none items-center justify-center rounded-full bg-white/10 text-xs text-white transition hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
          >
            {paused ? '▶' : '❚❚'}
          </button>
        </div>
      ) : null}
    </section>
  );
}

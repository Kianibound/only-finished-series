import Image from 'next/image';
import { RandomSeriesButton } from '@/components/random-series-button';

interface HeroProps {
  genre?: string;
  type?: string;
  minRating?: string;
}

export function Hero({ genre, type, minRating }: HeroProps) {
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative h-[45vh] min-h-[320px] overflow-hidden border-b border-zinc-800 sm:h-[52vh] lg:h-[55vh]"
    >
      {/* Slow cinematic drift: the static poster collage feels alive without
          pulling attention from the headline. */}
      <Image
        src="/hero.jpg"
        alt="Backdrops from finished series"
        fill
        priority
        sizes="100vw"
        className="hero-ken-burns object-cover object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/50 to-zinc-950/10" />
      <div className="relative mx-auto flex h-full max-w-7xl items-center px-4 py-10">
        <div className="max-w-2xl rounded-2xl border border-white/10 bg-zinc-950/55 p-6 shadow-2xl backdrop-blur-md sm:p-8">
          <p className="mb-2 text-sm font-medium tracking-wide text-emerald-400">
            Finished Series
          </p>
          <h1
            id="hero-heading"
            className="text-4xl font-bold tracking-tight sm:text-5xl"
          >
            Only finished series
          </h1>
          <p className="mt-3 text-base text-zinc-200 sm:text-lg">
            Every show here has ended. No waiting for a next season, no
            cancelled-on-a-cliffhanger surprises.
          </p>
          <div className="mt-5">
            <RandomSeriesButton
              genre={genre}
              type={type}
              minRating={minRating}
            />
          </div>
        </div>
      </div>
    </section>
  );
}

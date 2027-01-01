'use client';

import { useMemo, useRef, useState } from 'react';
import type { EpisodeRatingDetail } from '@/lib/series-detail-data';

/**
 * Per-episode IMDb ratings chart (detail page). Custom SVG, no chart
 * library: one polyline + points per season, season bands behind,
 * hover/tap readout with season/episode + rating + votes. Numbers
 * only — no episode titles, so nothing can spoil. The section is
 * hidden entirely when there is no data (no fake chart, no empty
 * box); partial data shows exactly the rated episodes and states
 * coverage honestly. No animation, so reduced-motion needs nothing.
 */

const WIDTH = 720;
const HEIGHT = 300;
const PADDING = { left: 38, right: 14, top: 16, bottom: 34 };

/** Distinct, calm season colours on the graphite background. */
function seasonColor(seasonIndex: number): string {
  const hues = [152, 199, 262, 24, 340, 96, 46, 222, 288, 174, 12, 130];
  const hue = hues[seasonIndex % hues.length] as number;
  return `hsl(${hue} 62% 64%)`;
}

interface ChartPoint extends EpisodeRatingDetail {
  index: number;
  x: number;
  y: number;
  color: string;
}

function formatVotes(votes: number): string {
  return votes.toLocaleString('en-US');
}

function episodeLabel(point: EpisodeRatingDetail): string {
  return `S${point.seasonNumber} E${point.episodeNumber}`;
}

export function EpisodeRatingsChart({
  ratings,
  episodeCount,
}: {
  ratings: EpisodeRatingDetail[];
  episodeCount: number;
}) {
  const sorted = useMemo(
    () =>
      [...ratings].sort(
        (a, b) =>
          a.seasonNumber - b.seasonNumber || a.episodeNumber - b.episodeNumber,
      ),
    [ratings],
  );
  const [selected, setSelected] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const model = useMemo(() => {
    if (sorted.length === 0) {
      return null;
    }

    const seasons = [...new Set(sorted.map((item) => item.seasonNumber))];
    const minRating = Math.min(...sorted.map((item) => item.rating));
    const maxRating = Math.max(...sorted.map((item) => item.rating));
    let yMin = Math.max(0, Math.floor(minRating - 0.5));
    let yMax = Math.min(10, Math.ceil(maxRating + 0.5));

    if (yMax - yMin < 2) {
      yMin = Math.max(0, yMin - 1);
      yMax = Math.min(10, yMax + 1);
    }

    const plotWidth = WIDTH - PADDING.left - PADDING.right;
    const plotHeight = HEIGHT - PADDING.top - PADDING.bottom;
    const xFor = (index: number): number =>
      sorted.length === 1
        ? PADDING.left + plotWidth / 2
        : PADDING.left + (index / (sorted.length - 1)) * plotWidth;
    const yFor = (rating: number): number =>
      PADDING.top + (1 - (rating - yMin) / (yMax - yMin)) * plotHeight;

    const points: ChartPoint[] = sorted.map((item, index) => ({
      ...item,
      index,
      x: xFor(index),
      y: yFor(item.rating),
      color: seasonColor(seasons.indexOf(item.seasonNumber)),
    }));

    // Line segments per season, broken where episode numbers gap so
    // missing episodes are never drawn as if they existed.
    const segments: ChartPoint[][] = [];
    let current: ChartPoint[] = [];

    for (const point of points) {
      const previous = current[current.length - 1];

      if (
        previous &&
        (previous.seasonNumber !== point.seasonNumber ||
          point.episodeNumber !== previous.episodeNumber + 1)
      ) {
        if (current.length > 1) {
          segments.push(current);
        }
        current = [];
      }

      current.push(point);
    }

    if (current.length > 1) {
      segments.push(current);
    }

    // Season bands spanning each season's first..last rated episode.
    const bands = seasons.map((seasonNumber, seasonIndex) => {
      const seasonPoints = points.filter(
        (point) => point.seasonNumber === seasonNumber,
      );
      const first = seasonPoints[0] as ChartPoint;
      const last = seasonPoints[seasonPoints.length - 1] as ChartPoint;
      const step =
        sorted.length > 1 ? plotWidth / (sorted.length - 1) : plotWidth;
      const left = Math.max(PADDING.left, first.x - step / 2);
      const right = Math.min(WIDTH - PADDING.right, last.x + step / 2);

      return {
        seasonNumber,
        color: seasonColor(seasonIndex),
        left,
        width: Math.max(2, right - left),
        center: (left + right) / 2,
        shaded: seasonIndex % 2 === 1,
      };
    });

    const gridLines: number[] = [];

    for (let value = Math.ceil(yMin); value <= yMax; value += 1) {
      gridLines.push(value);
    }

    const best = points.reduce((a, b) => (b.rating > a.rating ? b : a));
    const weakest = points.reduce((a, b) => (b.rating < a.rating ? b : a));

    // Honest simple trend: mean of first third vs last third.
    let trend: 'rising' | 'falling' | 'steady' | null = null;

    if (points.length >= 6) {
      const third = Math.floor(points.length / 3);
      const mean = (list: ChartPoint[]): number =>
        list.reduce((sum, point) => sum + point.rating, 0) / list.length;
      const difference =
        mean(points.slice(points.length - third)) -
        mean(points.slice(0, third));
      trend =
        difference >= 0.3
          ? 'rising'
          : difference <= -0.3
            ? 'falling'
            : 'steady';
    }

    return { points, segments, bands, gridLines, yFor, best, weakest, trend };
  }, [sorted]);

  if (!model || sorted.length === 0) {
    return null;
  }

  const points = model.points;
  const totalEpisodes = Math.max(episodeCount, sorted.length);
  const selectedPoint =
    selected !== null ? (model.points[selected] ?? null) : null;

  function pickNearest(clientX: number): void {
    const svg = svgRef.current;

    if (!svg) {
      return;
    }

    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * WIDTH;
    let nearest = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;

    for (const point of points) {
      const distance = Math.abs(point.x - x);

      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = point.index;
      }
    }

    setSelected(nearest);
  }

  return (
    <section
      id="episode-ratings"
      aria-labelledby="episode-ratings-heading"
      className="scroll-mt-[8.5rem] outline-none sm:scroll-mt-24"
    >
      <h2
        id="episode-ratings-heading"
        className="text-[23px] font-extrabold tracking-tight"
      >
        Episode ratings
      </h2>
      <p className="mb-4 mt-1 text-sm text-zinc-400">
        {sorted.length >= totalEpisodes
          ? `IMDb ratings for all ${totalEpisodes} episodes.`
          : `IMDb ratings for ${sorted.length} of ${totalEpisodes} episodes.`}{' '}
        Numbers only — no episode titles, no spoilers.
      </p>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
        <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <div className="flex items-baseline gap-2">
            <dt className="font-semibold text-zinc-400">Best episode</dt>
            <dd className="font-bold text-zinc-100">
              {episodeLabel(model.best)} · {model.best.rating.toFixed(1)}
            </dd>
          </div>
          <div className="flex items-baseline gap-2">
            <dt className="font-semibold text-zinc-400">Weakest episode</dt>
            <dd className="font-bold text-zinc-100">
              {episodeLabel(model.weakest)} · {model.weakest.rating.toFixed(1)}
            </dd>
          </div>
          {model.trend ? (
            <div className="flex items-baseline gap-2">
              <dt className="font-semibold text-zinc-400">Overall trend</dt>
              <dd className="font-bold capitalize text-zinc-100">
                {model.trend}
              </dd>
            </div>
          ) : null}
        </dl>

        {/* Reserved-height readout: selecting a point never shifts layout. */}
        <p
          className="mb-2 flex min-h-6 items-center text-sm text-zinc-300"
          aria-live="polite"
        >
          {selectedPoint
            ? `${episodeLabel(selectedPoint)} · ${selectedPoint.rating.toFixed(1)} / 10 · ${formatVotes(selectedPoint.votes)} IMDb votes`
            : 'Hover or tap a point to see its rating.'}
        </p>

        <div className="overflow-x-auto">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="block h-auto w-full min-w-[560px] touch-pan-y"
            role="img"
            aria-label={
              `Episode ratings chart: ${sorted.length} rated episodes, ` +
              `best ${episodeLabel(model.best)} at ${model.best.rating.toFixed(1)}, ` +
              `weakest ${episodeLabel(model.weakest)} at ${model.weakest.rating.toFixed(1)}` +
              (model.trend ? `, overall trend ${model.trend}` : '')
            }
            onPointerMove={(event) => pickNearest(event.clientX)}
            onPointerDown={(event) => pickNearest(event.clientX)}
            onPointerLeave={() => setSelected(null)}
          >
            {model.bands.map((band) => (
              <g key={band.seasonNumber}>
                {band.shaded ? (
                  <rect
                    x={band.left}
                    y={PADDING.top}
                    width={band.width}
                    height={HEIGHT - PADDING.top - PADDING.bottom}
                    fill="rgba(255,255,255,0.035)"
                  />
                ) : null}
                <text
                  x={band.center}
                  y={HEIGHT - 10}
                  textAnchor="middle"
                  fontSize="12"
                  fontWeight="700"
                  fill={band.color}
                >
                  S{band.seasonNumber}
                </text>
              </g>
            ))}

            {model.gridLines.map((value) => (
              <g key={value}>
                <line
                  x1={PADDING.left}
                  x2={WIDTH - PADDING.right}
                  y1={model.yFor(value)}
                  y2={model.yFor(value)}
                  stroke="rgba(255,255,255,0.09)"
                  strokeWidth="1"
                />
                <text
                  x={PADDING.left - 8}
                  y={model.yFor(value) + 4}
                  textAnchor="end"
                  fontSize="12"
                  fill="#a1a1aa"
                >
                  {value}
                </text>
              </g>
            ))}

            {model.segments.map((segment, segmentIndex) => (
              <polyline
                key={segmentIndex}
                points={segment
                  .map((point) => `${point.x},${point.y}`)
                  .join(' ')}
                fill="none"
                stroke={(segment[0] as ChartPoint).color}
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity="0.85"
              />
            ))}

            {model.points.map((point) => (
              <circle
                key={`${point.seasonNumber}-${point.episodeNumber}`}
                cx={point.x}
                cy={point.y}
                r={selected === point.index ? 6 : 3.5}
                fill={point.color}
                stroke="#0e1110"
                strokeWidth="1.5"
              />
            ))}

            {selectedPoint ? (
              <line
                x1={selectedPoint.x}
                x2={selectedPoint.x}
                y1={PADDING.top}
                y2={HEIGHT - PADDING.bottom}
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            ) : null}
          </svg>
        </div>

        {model.bands.length > 1 ? (
          <ul
            className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400"
            aria-label="Season colours"
          >
            {model.bands.map((band) => (
              <li key={band.seasonNumber} className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: band.color }}
                />
                Season {band.seasonNumber}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </section>
  );
}

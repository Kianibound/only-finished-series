'use client';

import { useState } from 'react';
import type { NetworkDetail } from '@/lib/series-api';

/**
 * Networks fact: one or two networks render as plain large text (no
 * inner box); three or more become clean pill chips, first three shown
 * with a "+N more" chip that expands the rest.
 */
export function DetailNetworks({ networks }: { networks: NetworkDetail[] }) {
  const [open, setOpen] = useState(false);

  if (networks.length === 0) {
    return <b className="text-[22px] leading-tight">—</b>;
  }

  if (networks.length <= 2) {
    return (
      <span
        className="flex min-h-[30px] items-center"
        title={networks.map((network) => network.name).join(', ')}
      >
        <b className="text-[clamp(19px,1.55vw,22px)] leading-[1.15] tracking-[-0.01em]">
          {networks.map((network) => network.name).join(' · ')}
        </b>
      </span>
    );
  }

  const shown = open ? networks : networks.slice(0, 3);
  const more = networks.length - shown.length;
  const chipClass =
    'inline-flex min-h-[25px] items-center rounded-full border border-emerald-300/50 bg-emerald-300/15 px-2.5 py-[3px] text-xs font-bold leading-tight text-emerald-300';

  return (
    <span
      className="flex flex-wrap gap-1.5"
      title={networks.map((network) => network.name).join(', ')}
    >
      {shown.map((network, index) => (
        <span
          key={network.slug}
          className={`${chipClass}${open && index >= 3 ? ' tag-in' : ''}`}
        >
          {network.name}
        </span>
      ))}
      {more > 0 ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Show ${more} more networks`}
          className={`${chipClass} transition duration-150 ease-out hover:-translate-y-px hover:bg-emerald-500 hover:text-emerald-950`}
        >
          +{more} more
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={`${chipClass} transition duration-150 ease-out hover:-translate-y-px hover:bg-emerald-500 hover:text-emerald-950`}
        >
          Show less
        </button>
      )}
    </span>
  );
}

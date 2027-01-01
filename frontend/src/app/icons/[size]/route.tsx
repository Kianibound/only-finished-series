import { brandIcon } from '@/lib/brand-icon';

/**
 * PNG app icons at the sizes browsers/platforms ask for:
 * /icons/16, /icons/32, /icons/48 (favicons, rounded graphite tile),
 * /icons/180 (apple touch), /icons/192 and /icons/512 (manifest),
 * /icons/maskable-512 (manifest maskable, extra safe-zone padding).
 */
const ICONS: Record<
  string,
  { size: number; rounded?: boolean; paddingRatio?: number }
> = {
  '16': { size: 16, rounded: true, paddingRatio: 0.08 },
  '32': { size: 32, rounded: true, paddingRatio: 0.1 },
  '48': { size: 48, rounded: true, paddingRatio: 0.12 },
  '180': { size: 180, paddingRatio: 0.16 },
  '192': { size: 192, paddingRatio: 0.14 },
  '512': { size: 512, paddingRatio: 0.14 },
  'maskable-512': { size: 512, paddingRatio: 0.22 },
};

export function generateStaticParams() {
  return Object.keys(ICONS).map((size) => ({ size }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> },
): Promise<Response> {
  const { size } = await params;
  const icon = ICONS[size];

  if (!icon) {
    return new Response('Not found', { status: 404 });
  }

  return brandIcon(icon.size, icon);
}

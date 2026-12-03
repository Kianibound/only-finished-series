import { API_BASE_URL } from './api-client';
import rawAvatars from '../../public/avatars/avatars.json';

export const ANONYMOUS_AVATAR = '/avatars/anonymous.webp';

export interface StarterAvatar {
  file: string;
  series: string;
  name: string;
  seriesLabel: string;
  nameLabel: string;
  src: string;
}

function prettify(value: string): string {
  return value
    .split('-')
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(' ');
}

export const STARTER_AVATARS: StarterAvatar[] = rawAvatars.map((entry) => ({
  file: entry.file,
  series: entry.series,
  name: entry.name,
  seriesLabel: prettify(entry.series),
  nameLabel: prettify(entry.name),
  src: `/avatars/${entry.file}`,
}));

export const AVATAR_SERIES = Array.from(
  new Map(
    STARTER_AVATARS.map((avatar) => [
      avatar.series,
      { slug: avatar.series, label: avatar.seriesLabel },
    ]),
  ).values(),
);

export function starterAvatarSrc(file: string | null | undefined): string {
  const found = file
    ? STARTER_AVATARS.find((avatar) => avatar.file === file)
    : undefined;

  return found?.src ?? ANONYMOUS_AVATAR;
}

export function avatarUrl(userId: number, version?: string | null): string {
  const base = `${API_BASE_URL}/users/${userId}/avatar`;

  return version ? `${base}?v=${encodeURIComponent(version)}` : base;
}

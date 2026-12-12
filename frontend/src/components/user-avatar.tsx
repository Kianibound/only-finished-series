'use client';

import { avatarUrl } from '@/lib/avatar';

const SIZE_CLASSES = {
  xs: 'h-6 w-6',
  sm: 'h-8 w-8',
  md: 'h-11 w-11',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24',
} as const;

type AvatarSize = keyof typeof SIZE_CLASSES;

interface UserAvatarProps {
  userId: number;
  version?: string | null;
  size?: AvatarSize;
  alt?: string;
  className?: string;
}

export function UserAvatar({
  userId,
  version,
  size = 'sm',
  alt = '',
  className = '',
}: UserAvatarProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={avatarUrl(userId, version)}
      alt={alt}
      width={96}
      height={96}
      loading="lazy"
      decoding="async"
      onError={(event) => {
        const image = event.currentTarget;

        if (image.dataset.fallback !== '1') {
          image.dataset.fallback = '1';
          image.src = '/avatars/anonymous.webp';
        }
      }}
      className={`shrink-0 rounded-full border border-zinc-700 bg-zinc-800 object-cover ${SIZE_CLASSES[size]} ${className}`}
    />
  );
}

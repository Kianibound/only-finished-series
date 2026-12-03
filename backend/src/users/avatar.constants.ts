export const STARTER_AVATARS = [
  'game-of-thrones-dragon-queen.webp',
  'game-of-thrones-swordsman.webp',
  'breaking-bad-teacher.webp',
  'breaking-bad-man-in-the-hat.webp',
  'stranger-things-flashlight-kid.webp',
  'stranger-things-girl-with-powers.webp',
  'friends-coffee-lover.webp',
  'friends-guitarist.webp',
  'the-office-boss.webp',
  'the-office-receptionist.webp',
  'dark-raincoat.webp',
  'dark-lantern-keeper.webp',
  'peaky-blinders-flat-cap.webp',
  'peaky-blinders-lady-in-pearls.webp',
  'chernobyl-official.webp',
  'chernobyl-scientist.webp',
  'true-detective-badge.webp',
  'true-detective-notebook.webp',
  'better-call-saul-colorful-lawyer.webp',
  'better-call-saul-partner.webp',
] as const;

export const ANONYMOUS_AVATAR = 'anonymous.webp';

export const AVATAR_SOURCES = ['starter', 'upload', 'provider'] as const;

export type AvatarSource = (typeof AVATAR_SOURCES)[number];

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

export const AVATAR_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
] as const;

export function isStarterAvatar(value: string): boolean {
  return (STARTER_AVATARS as readonly string[]).includes(value);
}

export function randomStarterAvatar(): string {
  return STARTER_AVATARS[Math.floor(Math.random() * STARTER_AVATARS.length)];
}

-- AlterTable
ALTER TABLE "OAuthAccount" ADD COLUMN     "photoUrl" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatarSource" TEXT NOT NULL DEFAULT 'starter',
ADD COLUMN     "avatarStarter" TEXT,
ADD COLUMN     "avatarUploadMime" TEXT;

-- Backfill a random starter avatar for existing accounts
UPDATE "User"
SET "avatarStarter" = (ARRAY[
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
  'better-call-saul-partner.webp'
])[floor(random() * 20) + 1]
WHERE "avatarStarter" IS NULL;


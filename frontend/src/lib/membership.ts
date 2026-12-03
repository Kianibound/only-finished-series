export function formatMembershipDuration(
  createdAt: string,
  now: Date = new Date(),
): string {
  const joined = new Date(createdAt);

  if (Number.isNaN(joined.getTime())) {
    return 'about 1 month';
  }

  let months =
    (now.getFullYear() - joined.getFullYear()) * 12 +
    (now.getMonth() - joined.getMonth());

  if (now.getDate() < joined.getDate()) {
    months -= 1;
  }

  months = Math.max(0, months);

  if (months < 1) {
    return 'about 1 month';
  }

  if (months < 12) {
    return `${months} ${months === 1 ? 'month' : 'months'}`;
  }

  const years = Math.floor(months / 12);
  return `${years} ${years === 1 ? 'year' : 'years'}`;
}

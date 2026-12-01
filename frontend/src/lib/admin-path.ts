export function isAdminPath(segment: string): boolean {
  const secret = process.env.ADMIN_PATH_SECRET?.trim();

  return Boolean(secret) && segment === secret;
}

export function safeReturnTo(value: string | string[] | undefined): string | null {
  const path = Array.isArray(value) ? value[0] : value;
  if (!path || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null;
  if (/^\/\(main\)\/(servers|dms|friends|map|feed|profile)(\?[A-Za-z0-9_=&%.-]*)?$/.test(path)) return path;
  if (/^\/conversation\/(dm|channel)\/[A-Za-z0-9._~%+-]+$/.test(path)) return path;
  if (path === '/new-message' || path === '/wrapped') return path;
  return null;
}

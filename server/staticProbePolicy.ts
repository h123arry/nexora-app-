const BLOCKED_PATH_SEGMENTS = /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.git|wp-admin|wp-login\.php|phpmyadmin|pma|cgi-bin|server-status)(?:\/|$)/i;
const PHP_SCRIPT_PATH = /\.php(?:\/|$)/i;

/** True for common web-server and CMS probes that should never reach the SPA fallback. */
export function isBlockedProbePath(pathname: string): boolean {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return false;
  const normalized = pathname.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  return PHP_SCRIPT_PATH.test(normalized) || BLOCKED_PATH_SEGMENTS.test(normalized);
}

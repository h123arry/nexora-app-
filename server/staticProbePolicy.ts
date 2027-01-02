const BLOCKED_PATH_SEGMENTS = /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.git(?:ignore|modules)?|\.aws|\.ssh|\.htaccess|\.htpasswd|\.ds_store|wp-admin|wp-login\.php|phpmyadmin|pma|cgi-bin|server-status|server-info|_profiler|_environment|actuator|vendor|debug|phpinfo|php-info)(?:\/|$)/i;
const PHP_SCRIPT_PATH = /\.php(?:\/|$)/i;

/** True for common web-server and CMS probes that should never reach the SPA fallback. */
export function isBlockedProbePath(pathname: string): boolean {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return false;
  const normalized = pathname.replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  let decoded = normalized;
  try { decoded = decodeURIComponent(normalized); } catch { /* Keep the raw path when percent-encoding is malformed. */ }
  return [normalized, decoded].some(candidate =>
    PHP_SCRIPT_PATH.test(candidate) || BLOCKED_PATH_SEGMENTS.test(candidate)
  );
}

/**
 * Keys whose values must never appear in logs.
 * Matching is case-insensitive and ignores separators (e.g. `apiKey`, `api_key`).
 */
const SENSITIVE_QUERY_KEYS =
  /^(password|passwd|secret|token|access[-_]?token|refresh[-_]?token|api[-_]?key|authorization|auth|jwt|session[-_]?id|card[-_]?number|cvv)$/i;

/** Masks a single value as `***`. */
const MASK = '***';

/**
 * Redacts values of sensitive query parameters from a URL/path string so
 * tokens and credentials never reach the logs. Unknown keys are preserved.
 */
export function redactUrlQuery(url: string): string {
  const queryIndex = url.indexOf('?');
  if (queryIndex === -1) return url;

  const base = url.slice(0, queryIndex);
  const query = url.slice(queryIndex + 1);

  const redacted = query
    .split('&')
    .filter((pair) => pair.length > 0)
    .map((pair) => {
      const eq = pair.indexOf('=');
      const key = eq === -1 ? pair : pair.slice(0, eq);
      return SENSITIVE_QUERY_KEYS.test(key) ? `${key}=${MASK}` : pair;
    })
    .join('&');

  return `${base}?${redacted}`;
}

const DATABASE_URL_PATTERN = /^(postgres(?:ql)?:\/\/[^:/@]+:)([^@]+)(@)/i;

/**
 * Masks the password portion of a PostgreSQL connection string so database
 * credentials never leak into error messages or logs.
 */
export function redactDatabaseUrl(url: string): string {
  return url.replace(DATABASE_URL_PATTERN, `$1${MASK}$3`);
}

/**
 * Removes the query string from a URL before it is logged.
 * The Yemot webhook carries the secret token and the caller's phone number
 * in the query, and neither may ever reach the logs.
 */
export function stripQuery(url: string | undefined): string {
  if (!url) return '';
  const i = url.indexOf('?');
  return i === -1 ? url : `${url.slice(0, i)}?[redacted]`;
}

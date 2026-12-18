/**
 * The ?next= value after sign-in: only a path inside this site (SEC-07).
 *
 * "/courses/x" is accepted; "//evil.example", "/\evil.example", "https://..." and
 * anything else that a browser could read as another host falls back to the default.
 */
export function safeNext(value: unknown, fallback = "/my-courses"): string {
  if (typeof value !== "string" || value.length > 512) return fallback;
  if (!value.startsWith("/")) return fallback;
  // "//host" and "/\host" are protocol-relative addresses of another site
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  // control characters (a tab or a newline inside "/\t/evil.example") are dropped
  // by browsers when parsing a URL, which could turn the path into "//evil..."
  if (/[\u0000-\u001f\u007f]/.test(value)) return fallback;
  return value;
}

/** /login?next=<path>, optionally with the reason to show. */
export function loginUrl(next: string, reason?: "expired"): string {
  const params = new URLSearchParams({ next });
  if (reason) params.set("reason", reason);
  return `/login?${params}`;
}

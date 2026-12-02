/**
 * Validates a post-sign-in return path. Accepts only same-origin relative paths
 * (keeping query and hash) and falls back to "/" for anything else.
 */
export function oauthReturnPath(value: unknown): string {
  // Rejecting control characters is intentional (they can smuggle redirects).
  // eslint-disable-next-line no-control-regex
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u001f\u007f]/.test(value)) return "/";
  // A fixed parsing origin keeps validation independent of the current page.
  const origin = "https://app.invalid";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin || target.pathname.startsWith("//")) return "/";
    return target.pathname + target.search + target.hash;
  } catch {
    return "/";
  }
}

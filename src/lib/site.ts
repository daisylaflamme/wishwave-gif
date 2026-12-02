/**
 * The public site address — one place for canonical URLs, Open Graph, the
 * native app's sign-in bridge and "manage on the web" links.
 * gifspark.lovable.app still works and redirects here.
 */
export const SITE_URL = "https://gifspark.app";

/** Absolute URL on the public site, e.g. siteUrl("/legal") → https://gifspark.app/legal */
export function siteUrl(path = "/"): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

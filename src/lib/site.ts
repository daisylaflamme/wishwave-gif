import siteConfig from "../../site.config.json";

/**
 * The public site address — the one place for canonical URLs, Open Graph,
 * structured data, the sitemap, the native sign-in bridge and "manage on the
 * web" links. Set in site.config.json; a VITE_SITE_URL environment value wins
 * (vite.config.ts passes it through). gifspark.lovable.app redirects here.
 */
export const SITE_URL: string = (
  (import.meta.env?.VITE_SITE_URL as string | undefined) || siteConfig.siteUrl
).replace(/\/+$/, "");

/** Absolute URL on the public site, e.g. siteUrl("/legal") → https://gifspark.app/legal */
export function siteUrl(path = "/", base: string = SITE_URL): string {
  return `${base.replace(/\/+$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

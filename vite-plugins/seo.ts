/**
 * Build-time SEO files, generated from src/lib/seo.ts and the site URL:
 *  - index.html gets the home page's title/description/canonical/Open Graph
 *    (dev and build) and, in builds, readable static content inside #root
 *  - dist/<route>/index.html for every other indexable page (e.g. /legal),
 *    with its own head and static content — for crawlers and tools that don't
 *    run JavaScript; the app replaces the static content when it starts
 *  - dist/sitemap.xml, dist/robots.txt, dist/llms.txt
 * It runs inside the normal `vite build`, so Lovable's pipeline needs nothing extra.
 */
import type { Plugin } from "vite";
import { INDEXABLE_ROUTES, ROUTES } from "../src/lib/seo";
import { fillHead, renderLlms, renderRobots, renderRoutePage, renderSitemap } from "../src/lib/seoRender";

// Vite parses href/src attributes during the build (decodeURI), which fails on "%SEO_URL%".
// So the URL placeholders are parked as harmless absolute URLs (ignored by Vite) and restored after.
const PARKED: Record<string, string> = {
  "%SEO_URL%": "https://seo-placeholder.invalid/seo-url",
  "%SITE_URL%": "https://seo-placeholder.invalid/site-url",
};
const park = (html: string) => html.replace(/%SEO_URL%|%SITE_URL%/g, (m) => PARKED[m]);
const unpark = (html: string) =>
  Object.entries(PARKED).reduce((h, [token, parked]) => h.split(parked).join(token), html);

export function seoPlugin(siteUrl: string): Plugin[] {
  let isBuild = false;
  let template = "";
  const parkPlaceholders: Plugin = {
    name: "gifspark-seo-park",
    transformIndexHtml: { order: "pre", handler: park },
  };
  const main: Plugin = {
    name: "gifspark-seo",
    // After Vite's own HTML build step, which is where "post" index.html hooks run.
    enforce: "post",
    configResolved(config) {
      isBuild = config.command === "build";
    },
    transformIndexHtml: {
      // "post": runs after Vite has added the built script/style tags.
      order: "post",
      handler(html) {
        html = unpark(html);
        template = html;
        return isBuild ? renderRoutePage(html, ROUTES.home, siteUrl) : fillHead(html, ROUTES.home, siteUrl);
      },
    },
    generateBundle: {
      order: "post",
      handler() {
      if (!template) this.error("index.html template was not captured");
      for (const route of INDEXABLE_ROUTES) {
        if (route.path === "/" || !route.path) continue;
        this.emitFile({
          type: "asset",
          fileName: `${route.path.replace(/^\//, "")}/index.html`,
          source: renderRoutePage(template, route, siteUrl),
        });
      }
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: renderSitemap(siteUrl) });
      this.emitFile({ type: "asset", fileName: "robots.txt", source: renderRobots(siteUrl) });
      this.emitFile({ type: "asset", fileName: "llms.txt", source: renderLlms(siteUrl) });
      },
    },
  };
  return [parkPlaceholders, main];
}

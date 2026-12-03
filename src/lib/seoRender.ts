/**
 * Pure renderers for the build-time SEO files. Used by vite-plugins/seo.ts and
 * tested in seoRender.test.ts. No browser APIs (runs in Node during the build).
 */
import { CREDIT_EXPLAINER } from "./creditPacks";
import { INDEXABLE_ROUTES, OG_IMAGE, ROUTES, type FallbackContent, type SeoRoute } from "./seo";
import { siteUrl } from "./site";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Fill index.html's %SEO_*% / %SITE_URL% placeholders for one route. */
export function fillHead(template: string, route: SeoRoute, base: string): string {
  const values: Record<string, string> = {
    "%SEO_TITLE%": escapeHtml(route.title),
    "%SEO_DESCRIPTION%": escapeHtml(route.description),
    "%SEO_URL%": escapeHtml(siteUrl(route.path ?? "/", base)),
    "%SITE_URL%": escapeHtml(base.replace(/\/+$/, "")),
  };
  return template.replace(/%SEO_TITLE%|%SEO_DESCRIPTION%|%SEO_URL%|%SITE_URL%/g, (m) => values[m]);
}

/** Readable HTML for #root before the app starts. Same look as the app's header and cards. */
export function renderFallback(content: FallbackContent): string {
  const sections = content.sections
    .map(
      (s) =>
        `<section${s.id ? ` id="${escapeHtml(s.id)}"` : ""}><h2>${escapeHtml(s.heading)}</h2>${s.lines
          .map((l) => `<p>${escapeHtml(l)}</p>`)
          .join("")}</section>`,
    )
    .join("");
  const links = content.links.map((l) => `<a href="${escapeHtml(l.href)}">${escapeHtml(l.label)}</a>`).join(" · ");
  return `<main class="seo-fallback"><h1>${escapeHtml(content.heading)}</h1><p class="seo-fallback-intro">${escapeHtml(
    content.intro,
  )}</p>${sections}<nav>${links}</nav></main>`;
}

/** Full static page for a route: route-specific head + fallback content inside #root. */
export function renderRoutePage(template: string, route: SeoRoute, base: string): string {
  const html = fillHead(template, route, base);
  return route.fallback ? html.replace("<!--seo-fallback-->", renderFallback(route.fallback)) : html;
}

export function renderSitemap(base: string): string {
  const urls = INDEXABLE_ROUTES.map(
    (r) => `  <url>\n    <loc>${escapeHtml(siteUrl(r.path!, base))}</loc>\n  </url>`,
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

/**
 * Everything is crawlable; private pages say noindex themselves (a robots.txt
 * block would stop crawlers from ever seeing that noindex).
 */
export function renderRobots(base: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl("/sitemap.xml", base)}\n`;
}

export function renderLlms(base: string): string {
  const u = (p: string) => siteUrl(p, base);
  return `# GifSpark

> GifSpark turns one portrait into a short looping animation, delivered as 3 files: an animated GIF, an animated WebP and a video with optional music. AI-powered, ready in seconds.

GifSpark is a web app (with iOS/Android apps on the way) that animates a single portrait photo with a motion style: wave, smile, dance, thumbs up, celebrate, or a short custom description. The person stays recognisable; the camera and background stay fixed.

- Optional greeting text (up to 80 characters) drawn into all three files, and optional decorative frames.
- Optional background music (video only): Chill ("Carefree", the default) or Cheerful ("Pinball Spring") by Kevin MacLeod (CC BY 4.0), previewable before choosing.
- Every creation gives 3 downloads: a video (MP4) with the greeting and music, and a silent animated WebP and GIF with the same greeting.
- Sign in with Google. ${CREDIT_EXPLAINER} Credits are bought on the website, and a receipt from Stripe is emailed to the account email. Failed generations are refunded automatically.
- Every animation is labelled as AI-generated. Uploaded photos are deleted right after processing and are not used to train AI models.

## Pages

- [Home](${u("/")}): ${ROUTES.home.description}
- [Trust & Safety](${u("/legal")}): ${ROUTES.legal.description}
- [Music credits](${u("/legal#music-credits")}): Attribution for the background music (CC BY 4.0).

## Optional

- [Sign in](${u("/auth")}): Account sign-in (not indexed).
- [Sitemap](${u("/sitemap.xml")})
`;
}

export { OG_IMAGE };

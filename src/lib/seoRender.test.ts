// @vitest-environment node
import { describe, expect, it } from "vitest";
import { INDEXABLE_ROUTES, OG_IMAGE, ROUTES } from "./seo";
import { escapeHtml, fillHead, renderFallback, renderLlms, renderRobots, renderRoutePage, renderSitemap } from "./seoRender";
import { SITE_URL } from "./site";

const BASE = "https://gifspark.app";
const TEMPLATE = `<html><head><title>%SEO_TITLE%</title>
<meta name="description" content="%SEO_DESCRIPTION%" data-rh="true" />
<link rel="canonical" href="%SEO_URL%" data-rh="true" />
<meta property="og:url" content="%SEO_URL%" data-rh="true" />
<meta property="og:image" content="%SITE_URL%/og-image.webp" data-rh="true" />
</head><body><div id="root"><!--seo-fallback--></div></body></html>`;

describe("site URL", () => {
  it("comes from site.config.json and has no trailing slash", () => {
    expect(SITE_URL).toBe("https://gifspark.app");
  });
});

describe("route table", () => {
  it("indexes only the public content pages", () => {
    expect(INDEXABLE_ROUTES.map((r) => r.path)).toEqual(["/", "/legal"]);
    for (const key of ["auth", "paymentSuccess", "paymentCancel", "paymentHistory", "notFound"] as const) {
      expect(ROUTES[key].indexable).toBe(false);
    }
  });

  it("every page has a unique title and a description of sensible length", () => {
    const titles = Object.values(ROUTES).map((r) => r.title);
    expect(new Set(titles).size).toBe(titles.length);
    for (const r of Object.values(ROUTES)) {
      expect(r.title).toMatch(/GifSpark/);
      expect(r.description.length).toBeGreaterThan(30);
      expect(r.description.length).toBeLessThanOrEqual(170);
    }
  });

  it("the share image is the 1200×630 WebP in public/", () => {
    expect(OG_IMAGE).toMatchObject({ path: "/og-image.webp", type: "image/webp", width: 1200, height: 630 });
  });
});

describe("sitemap.xml", () => {
  it("lists absolute URLs of indexable pages only", () => {
    const xml = renderSitemap(BASE);
    expect(xml).toContain("<loc>https://gifspark.app/</loc>");
    expect(xml).toContain("<loc>https://gifspark.app/legal</loc>");
    expect(xml).not.toMatch(/auth|payment|lovable\.app/);
    expect([...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].every(([, u]) => u.startsWith("https://"))).toBe(true);
  });
});

describe("robots.txt", () => {
  it("allows crawling (noindex pages say so themselves) and points to the absolute sitemap", () => {
    const txt = renderRobots(BASE);
    expect(txt).toContain("User-agent: *\nAllow: /");
    expect(txt).not.toContain("Disallow");
    expect(txt).toContain("Sitemap: https://gifspark.app/sitemap.xml");
  });
});

describe("llms.txt", () => {
  it("uses absolute links on the site and describes current features", () => {
    const txt = renderLlms(BASE);
    const links = [...txt.matchAll(/\]\(([^)]+)\)/g)].map(([, u]) => u);
    expect(links.length).toBeGreaterThan(3);
    expect(links.every((u) => u.startsWith("https://gifspark.app/"))).toBe(true);
    for (const feature of ["MP4", "WebP", "GIF", "music", "Kevin MacLeod", "credit"]) expect(txt).toContain(feature);
  });
});

describe("static page HTML", () => {
  it("fills the head for a route, escaping special characters", () => {
    const html = fillHead(TEMPLATE, ROUTES.legal, BASE);
    expect(html).toContain("<title>Trust &amp; Safety — GifSpark</title>");
    expect(html).toContain('<link rel="canonical" href="https://gifspark.app/legal" data-rh="true" />');
    expect(html).toContain('content="https://gifspark.app/legal"');
    expect(html).toContain('content="https://gifspark.app/og-image.webp"');
    expect(html).not.toMatch(/%[A-Z_]+%/);
  });

  it("puts readable content inside #root for the legal page, incl. music credits", () => {
    const html = renderRoutePage(TEMPLATE, ROUTES.legal, BASE);
    expect(html).toContain('<div id="root"><main class="seo-fallback"><h1>Built on trust, by design.</h1>');
    for (const s of ROUTES.legal.fallback.sections) expect(html).toContain(`<h2>${escapeHtml(s.heading)}</h2>`);
    expect(html).toContain('<section id="music-credits">');
    expect(html).toContain("&quot;Pinball Spring&quot; Kevin MacLeod (incompetech.com)");
  });

  it("escapes text in the fallback", () => {
    expect(renderFallback({ heading: "<b>&", intro: "x", sections: [], links: [{ href: '/"a', label: "<l>" }] })).toBe(
      '<main class="seo-fallback"><h1>&lt;b&gt;&amp;</h1><p class="seo-fallback-intro">x</p><nav><a href="/&quot;a">&lt;l&gt;</a></nav></main>',
    );
  });

  it("supports another site address (e.g. VITE_SITE_URL) without a trailing slash issue", () => {
    const html = fillHead(TEMPLATE, ROUTES.home, "https://staging.example.com/");
    expect(html).toContain('href="https://staging.example.com/"');
    expect(html).toContain("https://staging.example.com/og-image.webp");
  });
});

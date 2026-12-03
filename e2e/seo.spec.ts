import { expect, test, type Page } from "@playwright/test";
import { ROUTES } from "../src/lib/seo";
import { mockEverything } from "./support/backend";

// Per-page SEO tags as the browser (and Lovable's crawler pre-rendering) sees them.
async function seoTags(page: Page) {
  return page.evaluate(() => {
    const all = (sel: string) => Array.from(document.head.querySelectorAll(sel));
    const one = (sel: string, attr = "content") => document.head.querySelector(sel)?.getAttribute(attr) ?? null;
    return {
      title: document.title,
      description: one('meta[name="description"]'),
      canonical: one('link[rel="canonical"]', "href"),
      robots: one('meta[name="robots"]'),
      ogUrl: one('meta[property="og:url"]'),
      ogImage: one('meta[property="og:image"]'),
      counts: {
        description: all('meta[name="description"]').length,
        canonical: all('link[rel="canonical"]').length,
        ogTitle: all('meta[property="og:title"]').length,
      },
    };
  });
}

test.describe("SEO tags per page", () => {
  for (const [key, url, signedIn] of [
    ["home", "/", false],
    ["legal", "/legal", false],
  ] as const) {
    test(`${url} is indexable with its own tags`, async ({ page }) => {
      await mockEverything(page, { credits: 5, signedIn });
      await page.goto(url);
      const route = ROUTES[key];
      await expect(page).toHaveTitle(route.title);
      const tags = await seoTags(page);
      expect(tags).toMatchObject({
        description: route.description,
        canonical: `https://gifspark.app${route.path}`,
        ogUrl: `https://gifspark.app${route.path}`,
        ogImage: "https://gifspark.app/og-image.webp",
        robots: null,
        counts: { description: 1, canonical: 1, ogTitle: 1 },
      });
    });
  }

  for (const [key, url] of [
    ["auth", "/auth"],
    ["paymentCancel", "/payment-cancel"],
    ["paymentSuccess", "/payment-success?session_id=cs_test_mock"],
    ["paymentHistory", "/payment-history"],
    ["notFound", "/no-such-page"],
  ] as const) {
    test(`${url} is noindex`, async ({ page }) => {
      await mockEverything(page, { credits: 5, signedIn: key !== "auth" });
      await page.goto(url);
      await expect(page).toHaveTitle(ROUTES[key].title);
      const tags = await seoTags(page);
      expect(tags.robots).toBe("noindex");
      expect(tags.counts.description).toBe(1);
      if (key === "notFound") expect(tags.canonical).toBeNull();
    });
  }
});

test("Legal static summary stays in sync with the real Legal page", async ({ page }) => {
  await mockEverything(page, { credits: 5, signedIn: false });
  await page.goto("/legal");
  const fallback = ROUTES.legal.fallback;
  await expect(page.getByRole("heading", { level: 1, name: fallback.heading })).toBeVisible();
  const realHeadings = await page.getByRole("heading", { level: 2 }).allInnerTexts();
  for (const s of fallback.sections) {
    expect(realHeadings, `"${s.heading}" is a heading on /legal`).toContain(s.heading);
    if (s.id) await expect(page.locator(`#${s.id}`)).toBeAttached();
  }
});

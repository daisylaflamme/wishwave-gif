import { render, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { afterEach, describe, expect, it } from "vitest";
import { Seo } from "./Seo";

const head = () => document.head;
const meta = (sel: string) => head().querySelector(sel)?.getAttribute("content") ?? null;

afterEach(() => {
  document.head.innerHTML = "";
});

function renderSeo(page: Parameters<typeof Seo>[0]["page"]) {
  return render(
    <HelmetProvider>
      <Seo page={page} />
    </HelmetProvider>,
  );
}

describe("<Seo>", () => {
  it("indexable page: title, description, canonical, Open Graph, no robots tag", async () => {
    renderSeo("legal");
    await waitFor(() => expect(document.title).toBe("Trust & Safety — GifSpark"));
    expect(head().querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://gifspark.app/legal");
    expect(meta('meta[property="og:url"]')).toBe("https://gifspark.app/legal");
    expect(meta('meta[property="og:image"]')).toBe("https://gifspark.app/og-image.webp");
    expect(meta('meta[name="twitter:card"]')).toBe("summary_large_image");
    expect(meta('meta[name="description"]')).toMatch(/consent, privacy/);
    expect(head().querySelector('meta[name="robots"]')).toBeNull();
  });

  it.each(["auth", "paymentSuccess", "paymentCancel", "paymentHistory"] as const)("%s is noindex", async (page) => {
    renderSeo(page);
    await waitFor(() => expect(meta('meta[name="robots"]')).toBe("noindex"));
    expect(document.title).toMatch(/— GifSpark$/);
  });

  it("not-found page: noindex and no canonical", async () => {
    renderSeo("notFound");
    await waitFor(() => expect(document.title).toBe("Page not found — GifSpark"));
    expect(meta('meta[name="robots"]')).toBe("noindex");
    expect(head().querySelector('link[rel="canonical"]')).toBeNull();
    expect(head().querySelector('meta[property="og:url"]')).toBeNull();
  });

  it("replaces the static index.html tags instead of duplicating them", async () => {
    head().innerHTML = `<meta name="description" content="static" data-rh="true" /><meta property="og:title" content="static" data-rh="true" /><link rel="canonical" href="https://gifspark.app/" data-rh="true" />`;
    renderSeo("legal");
    await waitFor(() => expect(meta('meta[property="og:title"]')).toBe("Trust & Safety — GifSpark"));
    expect(head().querySelectorAll('meta[name="description"]')).toHaveLength(1);
    expect(head().querySelectorAll('meta[property="og:title"]')).toHaveLength(1);
    expect(head().querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
  });
});

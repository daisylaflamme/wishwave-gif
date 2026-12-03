/**
 * Per-page SEO metadata — one table used by:
 *  - <Seo> (Helmet) on each page, at runtime
 *  - the build plugin (vite-plugins/seo.ts): static per-page HTML, sitemap.xml,
 *    robots.txt and llms.txt
 * Keep this file free of browser APIs: vite.config.ts imports it in Node.
 */
import { CREDIT_EXPLAINER } from "./creditPacks";
import musicConfig from "../../render-worker/tracks.json" with { type: "json" };
import { creditLines } from "../../render-worker/lib/music.mjs";

export interface FallbackSection {
  id?: string;
  heading: string;
  lines: string[];
}

/** Readable HTML served inside #root before the app starts (replaced on mount). */
export interface FallbackContent {
  heading: string;
  intro: string;
  sections: FallbackSection[];
  links: { href: string; label: string }[];
}

export interface SeoRoute {
  /** Canonical path; null for pages without a fixed URL (Not Found). */
  path: string | null;
  title: string;
  description: string;
  /** Indexable pages go in the sitemap and get static HTML; others get noindex. */
  indexable: boolean;
  fallback?: FallbackContent;
}

export const OG_IMAGE = {
  path: "/og-image.webp",
  type: "image/webp",
  width: 1200,
  height: 630,
  alt: "GifSpark turns a portrait photo into a short animated greeting video",
} as const;

const musicCredits = (["cheerful", "chill"] as const).map((style) => creditLines(musicConfig, style)!);

export const ROUTES = {
  home: {
    path: "/",
    title: "GifSpark — Animate your photos in seconds",
    description:
      "Turn one portrait into 3 files: an animated GIF, an animated WebP and a video with music. Add a short message. AI-powered, ready in seconds.",
    indexable: true,
    fallback: {
      heading: "GifSpark",
      intro: "Turn one portrait into a GIF, a WebP and a video with music — short loops you can send anywhere, in seconds.",
      sections: [
        {
          heading: "Upload a Photo",
          lines: [
            "One portrait → a short looping animation in seconds. Best results: a clear, front-facing photo.",
            "You'll get 3 files to download: an animated GIF, an animated WebP, and a video with music. Your message is on all three.",
          ],
        },
        {
          heading: "Customize",
          lines: [
            "Motion: wave, smile, dance, thumbs up, celebrate — or describe your own.",
            "Add a short message (up to 80 characters) and an optional frame.",
            "Music: Chill (“Carefree”), Cheerful (“Pinball Spring”) or no music — listen before you choose.",
          ],
        },
        {
          heading: "Download and share",
          lines: [
            "Every creation gives you all three: a video (MP4) with music, plus a silent animated WebP and GIF.",
            "Animations are AI-generated and clearly labelled. Sign in with Google.",
            CREDIT_EXPLAINER,
          ],
        },
      ],
      links: [
        { href: "/legal", label: "Trust & Safety" },
        { href: "/legal#privacy", label: "Privacy" },
        { href: "/legal#music-credits", label: "Music credits" },
      ],
    },
  },
  legal: {
    path: "/legal",
    title: "Trust & Safety — GifSpark",
    description:
      "How GifSpark handles consent, privacy, AI disclosure, safety and abuse reporting for animated photos, plus music credits.",
    indexable: true,
    fallback: {
      heading: "Built on trust, by design.",
      intro:
        "We built GifSpark to be fun, safe, and respectful. You stay in control of your data, your images, and how they're used.",
      sections: [
        { id: "overview", heading: "The basics", lines: ["Five things that are always true at GifSpark."] },
        { id: "consent", heading: "Consent & ownership", lines: ["Your responsibility before you upload."] },
        { id: "privacy", heading: "Privacy & data handling", lines: ["Plain English. No hidden tricks."] },
        { id: "payments", heading: "Payments & receipts", lines: [CREDIT_EXPLAINER, "A receipt from Stripe is emailed to your account email."] },
        { id: "ai", heading: "AI-generated content", lines: ["What AI can — and can't — do here."] },
        { id: "safety", heading: "Safety & misuse policy", lines: ["A short list. We take it seriously."] },
        { id: "report", heading: "Report abuse", lines: ["See something off? Let us know."] },
        { id: "music-credits", heading: "Music credits", lines: musicCredits.flat() },
      ],
      links: [{ href: "/", label: "Create an animated photo" }],
    },
  },
  auth: {
    path: "/auth",
    title: "Sign in — GifSpark",
    description: "Sign in to GifSpark with Google to turn your portraits into animated photos and short videos.",
    indexable: false,
  },
  paymentSuccess: {
    path: "/payment-success",
    title: "Payment received — GifSpark",
    description: "Your GifSpark credits are being added to your account.",
    indexable: false,
  },
  paymentCancel: {
    path: "/payment-cancel",
    title: "Payment cancelled — GifSpark",
    description: "Your GifSpark payment was cancelled. You have not been charged.",
    indexable: false,
  },
  paymentHistory: {
    path: "/payment-history",
    title: "Payment history — GifSpark",
    description: "Your GifSpark credit purchases.",
    indexable: false,
  },
  notFound: {
    path: null,
    title: "Page not found — GifSpark",
    description: "This page doesn't exist on GifSpark.",
    indexable: false,
  },
} satisfies Record<string, SeoRoute>;

export type RouteKey = keyof typeof ROUTES;

/** Indexable routes, in sitemap order. */
export const INDEXABLE_ROUTES: SeoRoute[] = Object.values(ROUTES).filter((r) => r.indexable);

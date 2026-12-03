// What a credit buys and the packs on sale. One place, so every screen (and the
// search text in seo.ts / seoRender.ts) says the same thing.

export const CREDIT_MEANING = "1 credit = 1 photo animated (GIF, WebP and video).";
export const CREDIT_EXPLAINER = `${CREDIT_MEANING} Credits never expire.`;

export interface CreditPack {
  priceId: string;
  credits: number;
  price: string;
  perPhoto: string;
  badge?: string;
  highlight?: boolean;
}

export const CREDIT_PACKS: readonly CreditPack[] = [
  { priceId: "credits_1_onetime", credits: 1, price: "$0.99", perPhoto: "$0.99 per photo" },
  { priceId: "credits_3_onetime", credits: 3, price: "$2.59", perPhoto: "$0.86 per photo", badge: "Save 13%" },
  { priceId: "credits_10_onetime", credits: 10, price: "$6.99", perPhoto: "$0.70 per photo", badge: "Best value", highlight: true },
];

export function creditsText(n: number): string {
  return `${n} ${n === 1 ? "credit" : "credits"}`;
}

/** 1 credit animates 1 photo. */
export function photosText(credits: number): string {
  return `${credits} ${credits === 1 ? "photo" : "photos"}`;
}

/** What a screen reader says for a pack, e.g. "3 credits, 3 photos, $2.59, $0.86 per photo, Save 13%". */
export function packLabel(pack: CreditPack): string {
  return [creditsText(pack.credits), photosText(pack.credits), pack.price, pack.perPhoto, pack.badge].filter(Boolean).join(", ");
}

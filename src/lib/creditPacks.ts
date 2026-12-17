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

// priceId is the Stripe price lookup key (get-stripe-price, create-checkout and
// payments-webhook find prices by it). Stripe prices can't be edited, so a price
// change needs new keys; the webhook keeps the old ones for earlier purchases.
export const CREDIT_PACKS: readonly CreditPack[] = [
  { priceId: "credits_1_v2", credits: 1, price: "$0.59", perPhoto: "$0.59 per photo" },
  { priceId: "credits_10_v2", credits: 10, price: "$2.49", perPhoto: "$0.25 per photo", badge: "Save 58%" },
  { priceId: "credits_30_v2", credits: 30, price: "$5.99", perPhoto: "$0.20 per photo", badge: "Best value", highlight: true },
];

export function creditsText(n: number): string {
  return `${n} ${n === 1 ? "credit" : "credits"}`;
}

/** 1 credit animates 1 photo. */
export function photosText(credits: number): string {
  return `${credits} ${credits === 1 ? "photo" : "photos"}`;
}

/** What a screen reader says for a pack, e.g. "10 credits, 10 photos, $2.49, $0.25 per photo, Save 58%". */
export function packLabel(pack: CreditPack): string {
  return [creditsText(pack.credits), photosText(pack.credits), pack.price, pack.perPhoto, pack.badge].filter(Boolean).join(", ");
}

// Stripe price lookup key -> credits to add. Pure (no Deno imports) so Vitest
// can check it against src/lib/creditPacks.ts.
//
// Stripe prices can't be edited, so a price change gets new lookup keys. Keep
// the old keys here: a checkout started before the switch, or a session that
// still uses an old price, must still add the right number of credits.

export type CreditPackage = { credits: number; name: string };

export const CREDIT_PACKAGES: Readonly<Record<string, CreditPackage>> = {
  // Current packs (December 2026): $0.59 / $2.49 / $5.99.
  credits_1_v2: { credits: 1, name: "1 credit" },
  credits_10_v2: { credits: 10, name: "10 credits" },
  credits_30_v2: { credits: 30, name: "30 credits" },
  // Earlier packs: $0.99 / $2.59 / $6.99. No longer sold; kept for in-flight purchases.
  credits_1_onetime: { credits: 1, name: "1 credit" },
  credits_3_onetime: { credits: 3, name: "3 credits" },
  credits_10_onetime: { credits: 10, name: "10 credits" },
};

/** The package for a lookup key; own keys only, so "toString" etc. never match. */
export function packageFor(priceId: string): CreditPackage | undefined {
  return Object.prototype.hasOwnProperty.call(CREDIT_PACKAGES, priceId) ? CREDIT_PACKAGES[priceId] : undefined;
}

/** The product id stored with a purchase: "credits_10_v2" and "credits_10_onetime" are both "credits_10". */
export function productIdFor(priceId: string): string {
  return priceId.replace(/_(onetime|v2)$/, "");
}

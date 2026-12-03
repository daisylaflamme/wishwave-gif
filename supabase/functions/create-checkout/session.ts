// Stripe Checkout Session parameters for a credit pack.
// No Deno/URL imports, so Vitest can test it.

/** The signed-in user, as returned by supabase.auth.getUser() for the caller's token. */
export interface VerifiedUser {
  id: string;
  email?: string;
}

/**
 * Every email and id comes from the verified user, never from the request body.
 * receipt_email makes Stripe email its own receipt after a live payment, even if
 * "Successful payments" is off in the Dashboard (test payments never send one
 * automatically). It isn't supported with Managed Payments: remove it if that is
 * ever turned on, because Stripe then sends the receipts itself.
 */
export function checkoutSessionParams(
  user: VerifiedUser,
  order: { priceId: string; stripePriceId: string; returnUrl: string },
) {
  const metadata = { userId: user.id, priceId: order.priceId };
  return {
    line_items: [{ price: order.stripePriceId, quantity: 1 }],
    mode: "payment" as const,
    ui_mode: "embedded" as const,
    return_url: order.returnUrl,
    ...(user.email && { customer_email: user.email }),
    metadata,
    payment_intent_data: { metadata, ...(user.email && { receipt_email: user.email }) },
  };
}

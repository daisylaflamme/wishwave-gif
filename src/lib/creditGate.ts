import { CREDIT_MEANING, creditsText } from "./creditPacks";

/**
 * Client-side credit rules for the create screen. The server is the source of
 * truth (runway-generate consumes the credit and refunds it if Runway rejects
 * the job); these only decide what the UI shows and blocks.
 */

/** Signed in, credits loaded, and none left. Signed-out users are never "out of credits". */
export function hasNoCredits(opts: { signedIn: boolean; loading: boolean; credits: number }): boolean {
  return opts.signedIn && !opts.loading && opts.credits <= 0;
}

/**
 * What happens when an out-of-credits user tries to act: the web app opens the
 * pricing dialog; the native app shows a neutral toast (no purchase UI in the app).
 */
export function outOfCreditsAction(native: boolean): "paywall" | "toast" {
  return native ? "toast" : "paywall";
}

/** Open the pricing dialog by itself once an out-of-credits web user has picked a photo (never mid-generation). */
export function shouldAutoOpenPaywall(opts: {
  native: boolean;
  noCredits: boolean;
  hasImage: boolean;
  isGenerating: boolean;
}): boolean {
  return !opts.native && opts.noCredits && opts.hasImage && !opts.isGenerating;
}

/** Line under the Animate button for signed-in users. */
export function creditsRemainingText(credits: number, noCredits: boolean): string {
  if (noCredits) return "0 credits left."; // the box below explains what a credit buys
  return `${creditsText(credits)} left. ${CREDIT_MEANING}`;
}

import { describe, expect, it } from "vitest";
import { creditsRemainingText, hasNoCredits, outOfCreditsAction, shouldAutoOpenPaywall } from "./creditGate";

describe("hasNoCredits", () => {
  it("is true only for a signed-in user with loaded credits at 0 (or below)", () => {
    expect(hasNoCredits({ signedIn: true, loading: false, credits: 0 })).toBe(true);
    expect(hasNoCredits({ signedIn: true, loading: false, credits: -1 })).toBe(true);
  });
  it("is false while credits are loading (no flash of the paywall)", () => {
    expect(hasNoCredits({ signedIn: true, loading: true, credits: 0 })).toBe(false);
  });
  it("is false for signed-out users (they are asked to sign in instead)", () => {
    expect(hasNoCredits({ signedIn: false, loading: false, credits: 0 })).toBe(false);
  });
  it("is false with credits left", () => {
    expect(hasNoCredits({ signedIn: true, loading: false, credits: 1 })).toBe(false);
  });
});

describe("out of credits", () => {
  it("web opens the pricing dialog; the native app only shows a toast (no purchase UI)", () => {
    expect(outOfCreditsAction(false)).toBe("paywall");
    expect(outOfCreditsAction(true)).toBe("toast");
  });

  it("auto-opens the paywall on web once a photo is picked, never mid-generation or in the app", () => {
    const base = { native: false, noCredits: true, hasImage: true, isGenerating: false };
    expect(shouldAutoOpenPaywall(base)).toBe(true);
    expect(shouldAutoOpenPaywall({ ...base, isGenerating: true })).toBe(false);
    expect(shouldAutoOpenPaywall({ ...base, native: true })).toBe(false);
    expect(shouldAutoOpenPaywall({ ...base, hasImage: false })).toBe(false);
    expect(shouldAutoOpenPaywall({ ...base, noCredits: false })).toBe(false);
  });
});

describe("creditsRemainingText", () => {
  it("pluralizes and explains the cost", () => {
    expect(creditsRemainingText(1, false)).toBe("1 credit left. 1 credit = 1 photo animated (GIF, WebP and video).");
    expect(creditsRemainingText(5, false)).toBe("5 credits left. 1 credit = 1 photo animated (GIF, WebP and video).");
    expect(creditsRemainingText(0, true)).toBe("0 credits left.");
  });
});

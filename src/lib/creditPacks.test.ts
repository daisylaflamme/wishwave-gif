import { describe, expect, it } from "vitest";
import { CREDIT_PACKS, packLabel, photosText } from "./creditPacks";

describe("credit packs", () => {
  it("says how many photos each pack animates", () => {
    expect(CREDIT_PACKS.map((p) => photosText(p.credits))).toEqual(["1 photo", "10 photos", "30 photos"]);
  });

  it("shows a per-photo price that matches the pack price", () => {
    for (const pack of CREDIT_PACKS) {
      const each = (Number(pack.price.slice(1)) / pack.credits).toFixed(2);
      expect(pack.perPhoto).toBe(`$${each} per photo`);
    }
  });

  it("reads out the whole pack to screen readers", () => {
    expect(CREDIT_PACKS.map(packLabel)).toEqual([
      "1 credit, 1 photo, $0.59, $0.59 per photo",
      "10 credits, 10 photos, $2.49, $0.25 per photo, Save 58%",
      "30 credits, 30 photos, $5.99, $0.20 per photo, Best value",
    ]);
  });

  it("only promises savings the prices deliver", () => {
    const single = Number(CREDIT_PACKS[0].price.slice(1));
    for (const pack of CREDIT_PACKS) {
      const saved = pack.badge?.match(/^Save (\d+)%$/);
      if (!saved) continue;
      const each = Number(pack.price.slice(1)) / pack.credits;
      expect(Math.round((1 - each / single) * 100)).toBe(Number(saved[1]));
    }
  });

  it("highlights exactly one pack: 30 credits, Best value", () => {
    const highlighted = CREDIT_PACKS.filter((p) => p.highlight);
    expect(highlighted.map((p) => [p.priceId, p.badge])).toEqual([["credits_30_v2", "Best value"]]);
  });
});

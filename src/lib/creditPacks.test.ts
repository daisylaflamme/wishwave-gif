import { describe, expect, it } from "vitest";
import { CREDIT_PACKS, packLabel, photosText } from "./creditPacks";

describe("credit packs", () => {
  it("says how many photos each pack animates", () => {
    expect(CREDIT_PACKS.map((p) => photosText(p.credits))).toEqual(["1 photo", "3 photos", "10 photos"]);
  });

  it("shows a per-photo price that matches the pack price", () => {
    for (const pack of CREDIT_PACKS) {
      const each = (Number(pack.price.slice(1)) / pack.credits).toFixed(2);
      expect(pack.perPhoto).toBe(`$${each} per photo`);
    }
  });

  it("reads out the whole pack to screen readers", () => {
    expect(CREDIT_PACKS.map(packLabel)).toEqual([
      "1 credit, 1 photo, $0.99, $0.99 per photo",
      "3 credits, 3 photos, $2.59, $0.86 per photo, Save 13%",
      "10 credits, 10 photos, $6.99, $0.70 per photo, Best value",
    ]);
  });
});

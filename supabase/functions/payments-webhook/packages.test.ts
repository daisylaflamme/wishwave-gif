import { describe, expect, it } from "vitest";
import { CREDIT_PACKS } from "../../../src/lib/creditPacks.ts";
import { packageFor, productIdFor } from "./packages.ts";

describe("payments-webhook packages", () => {
  it("adds the credits the pricing dialog promises for every pack on sale", () => {
    for (const pack of CREDIT_PACKS) {
      expect(packageFor(pack.priceId)?.credits).toBe(pack.credits);
    }
  });

  it("sells the new v2 packs", () => {
    expect(packageFor("credits_1_v2")).toEqual({ credits: 1, name: "1 credit" });
    expect(packageFor("credits_10_v2")).toEqual({ credits: 10, name: "10 credits" });
    expect(packageFor("credits_30_v2")).toEqual({ credits: 30, name: "30 credits" });
  });

  it("still honours the old lookup keys for purchases already in progress", () => {
    expect(packageFor("credits_1_onetime")?.credits).toBe(1);
    expect(packageFor("credits_3_onetime")?.credits).toBe(3);
    expect(packageFor("credits_10_onetime")?.credits).toBe(10);
  });

  it("ignores unknown keys, including inherited names", () => {
    for (const key of ["credits_30_onetime", "credits_5_v2", "", "toString", "__proto__", "constructor"]) {
      expect(packageFor(key)).toBeUndefined();
    }
  });

  it("stores the same product id for old and new keys", () => {
    expect(productIdFor("credits_10_v2")).toBe("credits_10");
    expect(productIdFor("credits_10_onetime")).toBe("credits_10");
    expect(productIdFor("credits_30_v2")).toBe("credits_30");
  });
});

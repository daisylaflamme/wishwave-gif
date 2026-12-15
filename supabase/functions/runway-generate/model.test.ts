import { describe, expect, it } from "vitest";
import { buildRunwayBody, DEFAULT_MODEL, estimateCredits, resolveModel } from "./model.ts";

describe("resolveModel", () => {
  it("keeps today's behaviour when nothing is set", () => {
    expect(resolveModel()).toEqual({ model: "gen4_turbo", ratio: "1280:720", estimatedCredits: 25 });
    expect(resolveModel("", "")).toEqual(resolveModel());
  });

  it("falls back to the default for an unknown model", () => {
    expect(resolveModel("gen5_ultra").model).toBe(DEFAULT_MODEL);
    expect(resolveModel("toString").model).toBe(DEFAULT_MODEL);
  });

  it("selects Grok Imagine Lite at 720p and 480p", () => {
    expect(resolveModel(" grok_imagine_1_5_lite ")).toEqual({
      model: "grok_imagine_1_5_lite",
      ratio: "1280:720",
      estimatedCredits: 16,
    });
    expect(resolveModel("grok_imagine_1_5_lite", "854:480")).toEqual({
      model: "grok_imagine_1_5_lite",
      ratio: "854:480",
      estimatedCredits: 11,
    });
  });

  it("ignores a ratio the model doesn't list", () => {
    expect(resolveModel("gen4_turbo", "854:480").ratio).toBe("1280:720");
  });
});

describe("estimateCredits", () => {
  it("matches Runway's per-second pricing for a 5-second clip", () => {
    expect(estimateCredits("gen4_turbo", "1280:720")).toBe(25);
    expect(estimateCredits("grok_imagine_1_5_lite", "1280:720")).toBe(16);
    expect(estimateCredits("grok_imagine_1_5_lite", "854:480")).toBe(11);
  });
});

describe("buildRunwayBody", () => {
  it("sends the resolved model and ratio with a 5-second duration", () => {
    const body = buildRunwayBody(resolveModel("grok_imagine_1_5_lite"), "https://x/p.jpg", "wave");
    expect(body).toEqual({
      model: "grok_imagine_1_5_lite",
      promptImage: "https://x/p.jpg",
      promptText: "wave",
      duration: 5,
      ratio: "1280:720",
    });
  });
});

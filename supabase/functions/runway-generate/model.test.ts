import { describe, expect, it } from "vitest";
import {
  buildRunwayBody,
  DEFAULT_MODEL,
  buildSuccessBody,
  estimateCredits,
  parseUserIdList,
  resolveModel,
  resolveModelForUser,
} from "./model.ts";

const GROK_480 = { model: "grok_imagine_1_5_lite", ratio: "auto_480p", estimatedCredits: 11 };
const GROK_720 = { model: "grok_imagine_1_5_lite", ratio: "auto_720p", estimatedCredits: 16 };
const GEN4 = { model: "gen4_turbo", ratio: "1280:720", estimatedCredits: 25 };

describe("resolveModel", () => {
  it("defaults to Grok Imagine Lite at auto_480p when nothing is set", () => {
    expect(DEFAULT_MODEL).toBe("grok_imagine_1_5_lite");
    expect(resolveModel()).toEqual(GROK_480);
    expect(resolveModel("", "")).toEqual(GROK_480);
    expect(resolveModel(null, null)).toEqual(GROK_480);
  });

  it("falls back to the default for an unknown model", () => {
    expect(resolveModel("gen5_ultra")).toEqual(GROK_480);
    expect(resolveModel("toString")).toEqual(GROK_480);
  });

  it("switches back to gen4_turbo with RUNWAY_MODEL=gen4_turbo", () => {
    expect(resolveModel("gen4_turbo")).toEqual(GEN4);
    expect(resolveModel(" gen4_turbo ", "1280:720")).toEqual(GEN4);
  });

  it("selects Grok Imagine Lite at 480p (default) and 720p", () => {
    expect(resolveModel(" grok_imagine_1_5_lite ")).toEqual(GROK_480);
    expect(resolveModel("grok_imagine_1_5_lite", "auto_720p")).toEqual(GROK_720);
  });

  it("sends Grok Imagine Lite the resolution presets Runway accepts, never a W:H ratio", () => {
    expect(resolveModel("grok_imagine_1_5_lite", "854:480").ratio).toBe("auto_480p");
    expect(resolveModel("grok_imagine_1_5_lite", "auto_480p").ratio).toBe("auto_480p");
    expect(resolveModel("grok_imagine_1_5_lite", "1280:720").ratio).toBe("auto_720p");
    expect(resolveModel("grok_imagine_1_5_lite", " auto_720p ").ratio).toBe("auto_720p");
  });

  it("gives each model only ratios it accepts, falling back to that model's default", () => {
    for (const bad of ["999:1", "toString", "constructor", "auto_1080p", "AUTO_480P"]) {
      expect(resolveModel("grok_imagine_1_5_lite", bad)).toEqual(GROK_480);
      expect(resolveModel(undefined, bad)).toEqual(GROK_480);
    }
    for (const bad of ["854:480", "auto_480p", "auto_720p", "toString"]) {
      expect(resolveModel("gen4_turbo", bad)).toEqual(GEN4);
    }
  });
});

describe("resolveModelForUser", () => {
  const ME = "11111111-2222-3333-4444-555555555555";
  const OTHER = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const STRANGER = "99999999-8888-7777-6666-555555555555";
  const DEFAULT = { ...GROK_480, test: false };
  // With Grok as the default, the override is mostly useful for trying gen4_turbo.
  const testEnv = {
    RUNWAY_TEST_MODEL: "gen4_turbo",
    RUNWAY_TEST_USER_IDS: ` ${OTHER} , ${ME.toUpperCase()} `,
  };

  it("gives an allowlisted user the test model, ignoring whitespace and case", () => {
    const expected = { ...GEN4, test: true };
    expect(resolveModelForUser(ME, testEnv)).toEqual(expected);
    expect(resolveModelForUser(` ${OTHER.toUpperCase()} `, testEnv)).toEqual(expected);
  });

  it("still applies a Grok test model and ratio", () => {
    const env = { ...testEnv, RUNWAY_TEST_MODEL: "grok_imagine_1_5_lite", RUNWAY_TEST_RATIO: "auto_720p" };
    expect(resolveModelForUser(ME, env)).toEqual({ ...GROK_720, test: true });
  });

  it("keeps the default for a user not on the list", () => {
    expect(resolveModelForUser(STRANGER, testEnv)).toEqual(DEFAULT);
  });

  it("keeps the default when there is no user id", () => {
    expect(resolveModelForUser(null, testEnv)).toEqual(DEFAULT);
    expect(resolveModelForUser(undefined, testEnv)).toEqual(DEFAULT);
    expect(resolveModelForUser("", { ...testEnv, RUNWAY_TEST_USER_IDS: "," })).toEqual(DEFAULT);
  });

  it("does nothing when the list is empty or missing", () => {
    for (const list of ["", " , ", undefined, null]) {
      expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_USER_IDS: list })).toEqual(DEFAULT);
    }
  });

  it("falls back to the global path for an unknown or empty test model", () => {
    for (const model of ["gen5_ultra", "", "toString", undefined]) {
      expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_MODEL: model })).toEqual(DEFAULT);
    }
  });

  it("uses the test model's default ratio when the test ratio is invalid or missing", () => {
    const grokTest = { ...testEnv, RUNWAY_TEST_MODEL: "grok_imagine_1_5_lite" };
    for (const ratio of ["999:1", "auto_1080p", undefined]) {
      expect(resolveModelForUser(ME, { ...grokTest, RUNWAY_TEST_RATIO: ratio })).toEqual({ ...GROK_480, test: true });
    }
    expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_RATIO: "auto_480p" })).toEqual({ ...GEN4, test: true });
  });

  it("still applies the global RUNWAY_MODEL to everyone else", () => {
    const env = { ...testEnv, RUNWAY_MODEL: "gen4_turbo" };
    expect(resolveModelForUser(STRANGER, env)).toEqual({ ...GEN4, test: false });
    expect(resolveModelForUser(ME, { ...env, RUNWAY_TEST_MODEL: "" })).toEqual({ ...GEN4, test: false });
    const grok720 = { RUNWAY_MODEL: "grok_imagine_1_5_lite", RUNWAY_RATIO: "1280:720" };
    expect(resolveModelForUser(STRANGER, grok720)).toEqual({ ...GROK_720, test: false });
    expect(resolveModelForUser(STRANGER, {})).toEqual(DEFAULT);
  });
});

describe("buildSuccessBody", () => {
  const ME = "11111111-2222-3333-4444-555555555555";
  const STRANGER = "99999999-8888-7777-6666-555555555555";
  const testEnv = {
    RUNWAY_TEST_MODEL: "grok_imagine_1_5_lite",
    RUNWAY_TEST_RATIO: "854:480",
    RUNWAY_TEST_USER_IDS: ME,
  };

  it("adds model, ratio and test for a test-override caller", () => {
    expect(buildSuccessBody("job-1", resolveModelForUser(ME, testEnv))).toEqual({
      jobId: "job-1",
      model: "grok_imagine_1_5_lite",
      ratio: "auto_480p",
      test: true,
    });
  });

  it("returns exactly { jobId } for everyone else", () => {
    const body = buildSuccessBody("job-1", resolveModelForUser(STRANGER, testEnv));
    expect(body).toEqual({ jobId: "job-1" });
    expect(Object.keys(body)).toEqual(["jobId"]);
  });

  it("returns exactly { jobId } when the model comes from the global RUNWAY_MODEL", () => {
    const video = resolveModelForUser(STRANGER, { RUNWAY_MODEL: "gen4_turbo" });
    expect(video.model).toBe("gen4_turbo");
    expect(Object.keys(buildSuccessBody("job-1", video))).toEqual(["jobId"]);
  });
});

describe("parseUserIdList", () => {
  it("trims, lowercases and drops empty entries", () => {
    expect([...parseUserIdList(" A-1 ,,b-2, ")]).toEqual(["a-1", "b-2"]);
    expect(parseUserIdList(undefined).size).toBe(0);
  });
});

describe("estimateCredits", () => {
  it("matches Runway's per-second pricing for a 5-second clip", () => {
    expect(estimateCredits("gen4_turbo", "1280:720")).toBe(25);
    expect(estimateCredits("grok_imagine_1_5_lite", "auto_720p")).toBe(16);
    expect(estimateCredits("grok_imagine_1_5_lite", "auto_480p")).toBe(11);
  });

  it("prices an unlisted ratio at the model's default", () => {
    expect(estimateCredits("grok_imagine_1_5_lite", "toString")).toBe(11);
    expect(estimateCredits("gen4_turbo", "auto_480p")).toBe(25);
  });
});

describe("buildRunwayBody", () => {
  it("sends the resolved model and ratio with a 5-second duration", () => {
    expect(buildRunwayBody(resolveModel(), "https://x/p.jpg", "wave")).toEqual({
      model: "grok_imagine_1_5_lite",
      promptImage: "https://x/p.jpg",
      promptText: "wave",
      duration: 5,
      ratio: "auto_480p",
    });
    expect(buildRunwayBody(resolveModel("gen4_turbo"), "https://x/p.jpg", "wave").ratio).toBe("1280:720");
  });
});

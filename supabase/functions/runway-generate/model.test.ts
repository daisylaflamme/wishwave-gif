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
      ratio: "auto_720p",
      estimatedCredits: 16,
    });
    expect(resolveModel("grok_imagine_1_5_lite", "854:480")).toEqual({
      model: "grok_imagine_1_5_lite",
      ratio: "auto_480p",
      estimatedCredits: 11,
    });
  });

  it("sends Grok Imagine Lite the resolution presets Runway accepts, never a W:H ratio", () => {
    expect(resolveModel("grok_imagine_1_5_lite", "854:480").ratio).toBe("auto_480p");
    expect(resolveModel("grok_imagine_1_5_lite", "auto_480p").ratio).toBe("auto_480p");
    expect(resolveModel("grok_imagine_1_5_lite", "1280:720").ratio).toBe("auto_720p");
    expect(resolveModel("grok_imagine_1_5_lite", "auto_720p").ratio).toBe("auto_720p");
  });

  it("ignores a ratio the model doesn't list", () => {
    expect(resolveModel("gen4_turbo", "854:480").ratio).toBe("1280:720");
  });
});

describe("resolveModelForUser", () => {
  const ME = "11111111-2222-3333-4444-555555555555";
  const OTHER = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  const STRANGER = "99999999-8888-7777-6666-555555555555";
  const GEN4 = { model: "gen4_turbo", ratio: "1280:720", estimatedCredits: 25, test: false };
  const testEnv = {
    RUNWAY_TEST_MODEL: "grok_imagine_1_5_lite",
    RUNWAY_TEST_RATIO: "854:480",
    RUNWAY_TEST_USER_IDS: ` ${OTHER} , ${ME.toUpperCase()} `,
  };

  it("gives an allowlisted user the test model and ratio, ignoring whitespace and case", () => {
    const expected = { model: "grok_imagine_1_5_lite", ratio: "auto_480p", estimatedCredits: 11, test: true };
    expect(resolveModelForUser(ME, testEnv)).toEqual(expected);
    expect(resolveModelForUser(` ${OTHER.toUpperCase()} `, testEnv)).toEqual(expected);
  });

  it("keeps gen4_turbo for a user not on the list", () => {
    expect(resolveModelForUser(STRANGER, testEnv)).toEqual(GEN4);
  });

  it("keeps gen4_turbo when there is no user id", () => {
    expect(resolveModelForUser(null, testEnv)).toEqual(GEN4);
    expect(resolveModelForUser(undefined, testEnv)).toEqual(GEN4);
    expect(resolveModelForUser("", { ...testEnv, RUNWAY_TEST_USER_IDS: "," })).toEqual(GEN4);
  });

  it("does nothing when the list is empty or missing", () => {
    for (const list of ["", " , ", undefined, null]) {
      expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_USER_IDS: list })).toEqual(GEN4);
    }
  });

  it("falls back to the global path for an unknown or empty test model", () => {
    for (const model of ["gen5_ultra", "", "toString", undefined]) {
      expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_MODEL: model })).toEqual(GEN4);
    }
  });

  it("uses the test model's default ratio when the test ratio is invalid or missing", () => {
    const expected = { model: "grok_imagine_1_5_lite", ratio: "auto_720p", estimatedCredits: 16, test: true };
    expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_RATIO: "999:1" })).toEqual(expected);
    expect(resolveModelForUser(ME, { ...testEnv, RUNWAY_TEST_RATIO: undefined })).toEqual(expected);
  });

  it("still applies the global RUNWAY_MODEL to everyone else", () => {
    const env = { ...testEnv, RUNWAY_MODEL: "grok_imagine_1_5_lite", RUNWAY_RATIO: "854:480" };
    const globalGrok = { model: "grok_imagine_1_5_lite", ratio: "auto_480p", estimatedCredits: 11, test: false };
    expect(resolveModelForUser(STRANGER, env)).toEqual(globalGrok);
    expect(resolveModelForUser(ME, { ...env, RUNWAY_TEST_MODEL: "" })).toEqual(globalGrok);
    expect(resolveModelForUser(STRANGER, {})).toEqual(GEN4);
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
    const video = resolveModelForUser(STRANGER, { RUNWAY_MODEL: "grok_imagine_1_5_lite" });
    expect(video.model).toBe("grok_imagine_1_5_lite");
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
});

describe("buildRunwayBody", () => {
  it("sends the resolved model and ratio with a 5-second duration", () => {
    const body = buildRunwayBody(resolveModel("grok_imagine_1_5_lite"), "https://x/p.jpg", "wave");
    expect(body).toEqual({
      model: "grok_imagine_1_5_lite",
      promptImage: "https://x/p.jpg",
      promptText: "wave",
      duration: 5,
      ratio: "auto_720p",
    });
  });
});

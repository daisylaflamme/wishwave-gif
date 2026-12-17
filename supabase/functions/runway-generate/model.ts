// Which Runway video model runway-generate calls. Pure (no Deno imports) so
// Vitest and the comparison script can use it too.
//
// Switch models without a code change by setting Supabase secrets:
//   RUNWAY_MODEL  gen4_turbo (default) | grok_imagine_1_5_lite
//   RUNWAY_RATIO  optional, e.g. "auto_480p" for Grok Imagine Lite at 480p
//                 (the older "854:480" spelling still works for that model)
//
// Try a model on a few accounts only (everyone else keeps the settings above):
//   RUNWAY_TEST_USER_IDS  comma-separated Supabase user UUIDs
//   RUNWAY_TEST_MODEL     a known model id; unknown or empty turns the test off
//   RUNWAY_TEST_RATIO     optional ratio for the test model
//
// Prices are Runway API credits ($0.01 each), from
// https://docs.dev.runwayml.com/guides/pricing/ (checked 2026-12-15).

export const CLIP_SECONDS = 5;

export type VideoModelId = "gen4_turbo" | "grok_imagine_1_5_lite";

type VideoModel = {
  /** Default output ratio sent to Runway. */
  ratio: string;
  /** Other ratios we allow via RUNWAY_RATIO, keyed to their credits per second. */
  creditsPerSecond: Record<string, number>;
  /** Flat credits per request (e.g. a charge for the start frame). */
  startFrameCredits: number;
  /** Other spellings of a ratio setting, mapped to the value Runway accepts for this model. */
  ratioAliases?: Record<string, string>;
};

export const VIDEO_MODELS: Record<VideoModelId, VideoModel> = {
  gen4_turbo: {
    ratio: "1280:720",
    creditsPerSecond: { "1280:720": 5 },
    startFrameCredits: 0,
  },
  grok_imagine_1_5_lite: {
    // This model only takes resolution presets; Runway rejects "W:H" ratios with a 400.
    ratio: "auto_720p",
    creditsPerSecond: { auto_720p: 3, auto_480p: 2 },
    startFrameCredits: 1,
    ratioAliases: { "1280:720": "auto_720p", "854:480": "auto_480p" },
  },
};

export const DEFAULT_MODEL: VideoModelId = "gen4_turbo";

export function isVideoModelId(value: unknown): value is VideoModelId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(VIDEO_MODELS, value);
}

export type ResolvedModel = { model: VideoModelId; ratio: string; estimatedCredits: number };

/**
 * Turn the RUNWAY_MODEL / RUNWAY_RATIO settings into what we send to Runway.
 * Unknown or empty values fall back to the default, so a typo in a secret
 * can never break generation.
 */
export function resolveModel(modelSetting?: string | null, ratioSetting?: string | null): ResolvedModel {
  const trimmed = modelSetting?.trim();
  const model = isVideoModelId(trimmed) ? trimmed : DEFAULT_MODEL;
  const config = VIDEO_MODELS[model];
  const ratioInput = ratioSetting?.trim();
  const wantedRatio = ratioInput ? (config.ratioAliases?.[ratioInput] ?? ratioInput) : ratioInput;
  const ratio = wantedRatio && config.creditsPerSecond[wantedRatio] !== undefined ? wantedRatio : config.ratio;
  return { model, ratio, estimatedCredits: estimateCredits(model, ratio) };
}

export type ModelEnv = {
  RUNWAY_MODEL?: string | null;
  RUNWAY_RATIO?: string | null;
  RUNWAY_TEST_MODEL?: string | null;
  RUNWAY_TEST_RATIO?: string | null;
  RUNWAY_TEST_USER_IDS?: string | null;
};

export type ResolvedModelForUser = ResolvedModel & { test: boolean };

/** Parse a comma-separated user id list: trimmed, lowercased, empties dropped. */
export function parseUserIdList(value?: string | null): Set<string> {
  const ids = new Set<string>();
  for (const part of (value ?? "").split(",")) {
    const id = part.trim().toLowerCase();
    if (id) ids.add(id);
  }
  return ids;
}

/**
 * Like resolveModel, but users listed in RUNWAY_TEST_USER_IDS get
 * RUNWAY_TEST_MODEL / RUNWAY_TEST_RATIO when the test model is a known one.
 * Anything missing or invalid falls back to the global settings.
 */
export function resolveModelForUser(userId: string | null | undefined, env: ModelEnv): ResolvedModelForUser {
  const id = userId?.trim().toLowerCase();
  const testModel = env.RUNWAY_TEST_MODEL?.trim();
  if (id && isVideoModelId(testModel) && parseUserIdList(env.RUNWAY_TEST_USER_IDS).has(id)) {
    return { ...resolveModel(testModel, env.RUNWAY_TEST_RATIO), test: true };
  }
  return { ...resolveModel(env.RUNWAY_MODEL, env.RUNWAY_RATIO), test: false };
}

/**
 * runway-generate's success response. Test-override callers also see which
 * model and ratio they got; everyone else gets exactly { jobId }.
 */
export function buildSuccessBody(jobId: unknown, video: ResolvedModelForUser) {
  return video.test ? { jobId, model: video.model, ratio: video.ratio, test: true as const } : { jobId };
}

/** Runway credits for one clip ($0.01 each). */
export function estimateCredits(model: VideoModelId, ratio: string, seconds = CLIP_SECONDS): number {
  const config = VIDEO_MODELS[model];
  const perSecond = config.creditsPerSecond[ratio] ?? config.creditsPerSecond[config.ratio];
  return perSecond * seconds + config.startFrameCredits;
}

/** The JSON body for POST https://api.dev.runwayml.com/v1/image_to_video. */
export function buildRunwayBody(resolved: ResolvedModel, promptImage: string, promptText: string) {
  return {
    model: resolved.model,
    promptImage,
    promptText,
    duration: CLIP_SECONDS,
    ratio: resolved.ratio,
  };
}

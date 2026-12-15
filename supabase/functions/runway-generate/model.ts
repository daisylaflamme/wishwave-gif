// Which Runway video model runway-generate calls. Pure (no Deno imports) so
// Vitest and the comparison script can use it too.
//
// Switch models without a code change by setting Supabase secrets:
//   RUNWAY_MODEL  gen4_turbo (default) | grok_imagine_1_5_lite
//   RUNWAY_RATIO  optional, e.g. "854:480" for Grok Imagine Lite at 480p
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
};

export const VIDEO_MODELS: Record<VideoModelId, VideoModel> = {
  gen4_turbo: {
    ratio: "1280:720",
    creditsPerSecond: { "1280:720": 5 },
    startFrameCredits: 0,
  },
  grok_imagine_1_5_lite: {
    ratio: "1280:720",
    creditsPerSecond: { "1280:720": 3, "854:480": 2 },
    startFrameCredits: 1,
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
  const wantedRatio = ratioSetting?.trim();
  const ratio = wantedRatio && config.creditsPerSecond[wantedRatio] !== undefined ? wantedRatio : config.ratio;
  return { model, ratio, estimatedCredits: estimateCredits(model, ratio) };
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

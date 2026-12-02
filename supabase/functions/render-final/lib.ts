// Pure helpers for render-final (no Deno or network imports, so Vitest can test them).

export const AUDIO_STYLES = ["cheerful", "chill", "none"] as const;
export type AudioStyle = (typeof AUDIO_STYLES)[number];

/** Whitelist: legacy "static", the DB default and anything unknown → handled explicitly. */
export function normalizeAudioStyle(value: unknown): AudioStyle {
  return value === "cheerful" || value === "chill" ? value : "none";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

export const GENERATED_BUCKET = "wishwave-generated";

/** Storage layout inside wishwave-generated (first folder = owner, matching the RLS policies). */
export function storagePaths(userId: string, generationId: string) {
  if (!isUuid(userId) || !isUuid(generationId)) throw new Error("Invalid ids");
  return {
    source: `${userId}/${generationId}.mp4`,
    overlay: `${userId}/${generationId}.overlay.png`,
    final: `${userId}/${generationId}.final.mp4`,
  };
}

/** Does this generation need a server render at all? */
export function needsRender(audioStyle: AudioStyle, hasMessage: boolean): boolean {
  return audioStyle !== "none" || hasMessage;
}

export function hasGreeting(message: unknown): boolean {
  return typeof message === "string" && message.trim().length > 0;
}

/** Supabase may return absolute or "/object/..." relative signed URLs; make them absolute. */
export function absoluteStorageUrl(supabaseUrl: string, signed: string): string {
  if (/^https?:\/\//i.test(signed)) return signed;
  const base = supabaseUrl.replace(/\/+$/, "");
  return signed.startsWith("/storage/v1/") ? `${base}${signed}` : `${base}/storage/v1${signed.startsWith("/") ? "" : "/"}${signed}`;
}

function assertStorageUrl(url: string, supabaseUrl: string, prefix: string, name: string) {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error(`${name} is not a URL`);
  }
  if (u.origin !== new URL(supabaseUrl).origin || !u.pathname.startsWith(prefix)) {
    throw new Error(`${name} is not a storage URL`);
  }
}

export interface RenderRequest {
  sourceUrl: string;
  overlayUrl: string | null;
  uploadUrl: string;
  audioStyle: AudioStyle;
}

/** Body sent to the render worker. Contains only signed URLs and an enum — no user text. */
export function buildRenderRequest(opts: {
  supabaseUrl: string;
  sourceUrl: string;
  overlayUrl: string | null;
  uploadUrl: string;
  audioStyle: unknown;
}): RenderRequest {
  const audioStyle = normalizeAudioStyle(opts.audioStyle);
  const sourceUrl = absoluteStorageUrl(opts.supabaseUrl, opts.sourceUrl);
  const overlayUrl = opts.overlayUrl ? absoluteStorageUrl(opts.supabaseUrl, opts.overlayUrl) : null;
  const uploadUrl = absoluteStorageUrl(opts.supabaseUrl, opts.uploadUrl);
  assertStorageUrl(sourceUrl, opts.supabaseUrl, "/storage/v1/object/sign/", "sourceUrl");
  if (overlayUrl) assertStorageUrl(overlayUrl, opts.supabaseUrl, "/storage/v1/object/sign/", "overlayUrl");
  assertStorageUrl(uploadUrl, opts.supabaseUrl, "/storage/v1/object/upload/sign/", "uploadUrl");
  if (!needsRender(audioStyle, !!overlayUrl)) throw new Error("Nothing to render");
  return { sourceUrl, overlayUrl, uploadUrl, audioStyle };
}

export type RenderFinalResponse =
  | { status: "ready"; finalUrl: string; cached: boolean }
  | { status: "skipped"; finalUrl: string }
  | { status: "fallback"; error: string; message: string };

export const FALLBACK_MESSAGE =
  "We couldn't add the music and greeting this time. You can download the original video, or try again — it won't use a credit.";

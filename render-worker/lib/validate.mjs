// Validation for POST /render. Pure, so it can be unit-tested.

import { createHash, timingSafeEqual } from "node:crypto";
import { normalizeAudioStyle } from "./music.mjs";

export const LIMITS = Object.freeze({
  bodyBytes: 16 * 1024,
  videoBytes: 50 * 1024 * 1024,
  overlayBytes: 2 * 1024 * 1024,
  outputBytes: 30 * 1024 * 1024,
  downloadTimeoutMs: 20_000,
  ffmpegTimeoutMs: 45_000,
  uploadTimeoutMs: 20_000,
});

/** Constant-time secret comparison (hashing first makes lengths equal). */
export function secretMatches(given, expected) {
  if (typeof given !== "string" || typeof expected !== "string" || !expected) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Only URLs on our own Supabase storage are accepted (prevents SSRF).
 * @param {unknown} raw
 * @param {string} supabaseUrl
 * @param {string} pathPrefix e.g. "/storage/v1/object/sign/"
 */
export function isStorageUrl(raw, supabaseUrl, pathPrefix) {
  if (typeof raw !== "string" || raw.length > 4096) return false;
  let url, base;
  try {
    url = new URL(raw);
    base = new URL(supabaseUrl);
  } catch {
    return false;
  }
  return url.protocol === "https:" && url.origin === base.origin && url.pathname.startsWith(pathPrefix);
}

/**
 * @param {any} body parsed JSON
 * @param {string} supabaseUrl
 * @returns {{ ok: true, value: { sourceUrl: string, overlayUrl: string | null, uploadUrl: string, audioStyle: string } } | { ok: false, error: string }}
 */
export function validateRenderRequest(body, supabaseUrl) {
  if (!body || typeof body !== "object") return { ok: false, error: "bad_body" };
  const { sourceUrl, overlayUrl, uploadUrl, audioStyle } = body;
  if (!isStorageUrl(sourceUrl, supabaseUrl, "/storage/v1/object/sign/")) return { ok: false, error: "bad_source_url" };
  if (overlayUrl != null && !isStorageUrl(overlayUrl, supabaseUrl, "/storage/v1/object/sign/")) {
    return { ok: false, error: "bad_overlay_url" };
  }
  if (!isStorageUrl(uploadUrl, supabaseUrl, "/storage/v1/object/upload/sign/")) return { ok: false, error: "bad_upload_url" };
  if (audioStyle !== undefined && typeof audioStyle !== "string") return { ok: false, error: "bad_audio_style" };
  const style = normalizeAudioStyle(audioStyle);
  if (style === "none" && overlayUrl == null) return { ok: false, error: "nothing_to_render" };
  return { ok: true, value: { sourceUrl, overlayUrl: overlayUrl ?? null, uploadUrl, audioStyle: style } };
}

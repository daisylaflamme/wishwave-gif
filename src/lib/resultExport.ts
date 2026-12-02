/**
 * Pure helpers for exporting and sharing a finished greeting (no React, no DOM
 * except `downloadBlob`). Used by useResultExport.
 */

export type ExportFormat = "mp4" | "webp" | "gif";
/** "mp4" = final video (music + greeting); "original" = raw Runway video. */
export type BlobKey = "mp4" | "original" | "webp" | "gif";

export const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: "video/mp4",
  webp: "image/webp",
  gif: "image/gif",
};

export const SHARE_TEXT = "Check out my AI-generated GifSpark animation ✨";
export const SHARE_TITLE = "GifSpark animation";

export const EXPIRED_MESSAGE = "This video link has expired. Please regenerate from a fresh creation.";

/** The original video is an MP4 too; every other key is its own format. */
export function formatOf(key: BlobKey): ExportFormat {
  return key === "original" ? "mp4" : key;
}

/** e.g. gifspark-happy-birthday.mp4, gifspark-happy-birthday-original.mp4 */
export function filenameFor(fileLabel: string, format: ExportFormat, original = false): string {
  return `gifspark-${fileLabel}${original ? "-original" : ""}.${format}`;
}

/** Download an MP4 as a Blob; expired/forbidden signed links get a friendly message. */
export async function fetchMp4(url: string, fetchImpl: typeof fetch = fetch): Promise<Blob> {
  const res = await fetchImpl(url);
  if (!res.ok) {
    if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 410) {
      throw new Error(EXPIRED_MESSAGE);
    }
    throw new Error(`Couldn't download the video (status ${res.status}).`);
  }
  const blob = await res.blob();
  return blob.type === MIME_BY_FORMAT.mp4 ? blob : new Blob([blob], { type: MIME_BY_FORMAT.mp4 });
}

const WASM_ERROR_RE = /WebAssembly|wasm|CompileError|magic word|Aborted\(/i;

/** User-facing message for a failed export. */
export function friendlyExportError(key: BlobKey, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const isWasmError = WASM_ERROR_RE.test(raw);
  if (key === "webp" && isWasmError) return "Animated WebP is temporarily unavailable. Try GIF or the video instead.";
  if (key === "gif" && isWasmError) return "GIF export is temporarily unavailable. Try WebP or the video instead.";
  if (key === "mp4" || key === "original") {
    return raw.startsWith("Couldn't") || raw.startsWith("This video") ? raw : "Couldn't prepare the video. Please try again.";
  }
  return `Couldn't prepare ${key.toUpperCase()}. Try a different format.`;
}

/** What to share right now: the final video, or the original if rendering failed. */
export function shareTarget(finalUrl: string | null, videoUrl: string): { key: BlobKey; url: string } {
  return finalUrl ? { key: "mp4", url: finalUrl } : { key: "original", url: videoUrl };
}

/** Share links for the social buttons. */
export function shareLinks(shareUrl: string) {
  const text = encodeURIComponent(SHARE_TEXT);
  const url = encodeURIComponent(shareUrl);
  return {
    whatsapp: `https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${shareUrl}`)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${url}`,
    x: `https://twitter.com/intent/tweet?text=${text}&url=${url}`,
    email: `mailto:?subject=${encodeURIComponent("My GifSpark animation")}&body=${encodeURIComponent(`${SHARE_TEXT}\n\n${shareUrl}`)}`,
  };
}

/** Button text while an export is running (otherwise the base label). */
export function exportButtonLabel(key: BlobKey, exporting: BlobKey | null, progress: number, base: string): string {
  if (exporting !== key) return base;
  if (key === "mp4" || key === "original") return "Downloading…";
  return `Encoding ${key.toUpperCase()}… ${progress}%`;
}

/** Trigger a browser download of a Blob. */
export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

import { supabase } from "@/integrations/supabase/client";
import { renderOverlayPng, sanitizeMessage } from "@/lib/greetingOverlay";
import { normalizeAudioStyle, type AudioStyle } from "@/lib/music";
import { fetchVideoBlob, loadVideo } from "@/lib/videoSource";

export interface GenerationResult {
  generationId: string | null;
  /** Original Runway video (signed URL). */
  videoUrl: string;
  recipientMessage: string | null;
  audioStyle: AudioStyle;
  /** Final MP4 with greeting + music; null until rendered or if rendering failed. */
  finalUrl: string | null;
  /** User-facing reason when the final render failed (the original is still available). */
  renderError: string | null;
}

export const RENDER_FALLBACK_MESSAGE =
  "We couldn't add the music and greeting this time. You can download the original video, or try again — it won't use a credit.";

const CLIENT_TIMEOUT_MS = 90_000;
const GENERATED_BUCKET = "wishwave-generated";

export function needsFinalRender(r: Pick<GenerationResult, "audioStyle" | "recipientMessage">): boolean {
  return normalizeAudioStyle(r.audioStyle) !== "none" || sanitizeMessage(r.recipientMessage).length > 0;
}

async function videoSize(videoUrl: string): Promise<{ width: number; height: number }> {
  const local = await fetchVideoBlob(videoUrl);
  try {
    const v = await loadVideo(local);
    return { width: v.videoWidth, height: v.videoHeight };
  } finally {
    URL.revokeObjectURL(local);
  }
}

/** Draw the greeting at the video's size and store it next to the video for the render worker. */
export async function uploadGreetingOverlay(generationId: string, videoUrl: string, message: string): Promise<void> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.user) throw new Error("Not signed in");
  const { width, height } = await videoSize(videoUrl);
  const png = await renderOverlayPng(message, width, height);
  const { error } = await supabase.storage
    .from(GENERATED_BUCKET)
    .upload(`${session.user.id}/${generationId}.overlay.png`, png, { upsert: true, contentType: "image/png" });
  if (error) throw new Error(`Overlay upload failed: ${error.message}`);
}

type RenderFinalResult =
  | { status: "ready" | "skipped"; finalUrl: string }
  | { status: "fallback"; error: string; message?: string };

async function invokeRenderFinal(generationId: string): Promise<RenderFinalResult> {
  const { data, error } = await supabase.functions.invoke("render-final", { body: { generationId } });
  if (error) {
    // Non-2xx: the function still sends a JSON body (e.g. 409 overlay_missing).
    const ctx = (error as { context?: Response }).context;
    try {
      const body = await ctx?.json();
      if (body?.status === "fallback") return body;
    } catch {
      /* fall through */
    }
    throw error;
  }
  return data as RenderFinalResult;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * Get the final MP4 for a generation: cached if it exists, otherwise rendered
 * on the server. Never throws and never costs a credit; on failure it returns
 * `renderError` and the caller offers the original video.
 */
export async function ensureFinalVideo(
  r: Pick<GenerationResult, "generationId" | "videoUrl" | "recipientMessage" | "audioStyle">,
  opts: { uploadOverlayFirst?: boolean } = {},
): Promise<{ finalUrl: string | null; renderError: string | null }> {
  if (!needsFinalRender(r)) return { finalUrl: r.videoUrl, renderError: null };
  if (!r.generationId) return { finalUrl: null, renderError: RENDER_FALLBACK_MESSAGE };

  const message = sanitizeMessage(r.recipientMessage);
  const generationId = r.generationId;

  try {
    return await withTimeout(
      (async () => {
        if (opts.uploadOverlayFirst && message) await uploadGreetingOverlay(generationId, r.videoUrl, message);
        let res = await invokeRenderFinal(generationId);
        if (res.status === "fallback" && res.error === "overlay_missing" && message) {
          await uploadGreetingOverlay(generationId, r.videoUrl, message);
          res = await invokeRenderFinal(generationId);
        }
        if (res.status === "ready" || res.status === "skipped") return { finalUrl: res.finalUrl, renderError: null };
        return { finalUrl: null, renderError: (res.status === "fallback" && res.message) || RENDER_FALLBACK_MESSAGE };
      })(),
      CLIENT_TIMEOUT_MS,
    );
  } catch (err) {
    console.error("Final render failed:", err instanceof Error ? err.message : "unknown");
    return { finalUrl: null, renderError: RENDER_FALLBACK_MESSAGE };
  }
}

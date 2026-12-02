// render-final: produce (or return the cached) final MP4 for a generation —
// the Runway video with the greeting burned in and the chosen music track.
//
// Only the owner can call it. It never touches credits, so retries are free.
// Secrets: RENDER_WORKER_URL, RENDER_WORKER_SECRET (plus the usual Supabase ones).
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import {
  buildRenderRequest,
  FALLBACK_MESSAGE,
  GENERATED_BUCKET,
  hasGreeting,
  isUuid,
  needsRender,
  normalizeAudioStyle,
  storagePaths,
  type RenderFinalResponse,
} from "./lib.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const FINAL_URL_TTL_SECONDS = 60 * 60 * 24 * 7; // same as runway-poll
const INPUT_URL_TTL_SECONDS = 60 * 10;
const WORKER_TIMEOUT_MS = 60_000;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/** Log without personal data: no user ids, generation ids, messages or URLs. */
function logFailure(code: string, extra: Record<string, unknown> = {}) {
  console.error(JSON.stringify({ fn: "render-final", level: "error", code, ...extra }));
}

const fallback = (error: string): Response =>
  json({ status: "fallback", error, message: FALLBACK_MESSAGE } satisfies RenderFinalResponse);

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!SERVICE_ROLE) return json({ error: "Server misconfigured" }, 500);

    const userClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "Unauthorized" }, 401);
    const userId = userData.user.id;

    let body: { generationId?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    const generationId = body?.generationId;
    if (!isUuid(generationId)) return json({ error: "generationId is required" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    // --- Ownership and state ---
    const { data: row, error: rowErr } = await admin
      .from("generations")
      .select("user_id, status, video_url, audio_style, audio_url, recipient_name")
      .eq("id", generationId)
      .maybeSingle();
    if (rowErr || !row || row.user_id !== userId) return json({ error: "Forbidden" }, 403);
    if (row.status !== "ready") return json({ error: "Generation is not ready" }, 409);

    const audioStyle = normalizeAudioStyle(row.audio_style);
    const withGreeting = hasGreeting(row.recipient_name);
    const paths = storagePaths(userId, generationId);
    const bucket = admin.storage.from(GENERATED_BUCKET);

    // Nothing to add: the original is the final video.
    if (!needsRender(audioStyle, withGreeting)) {
      // Re-sign so old history items don't hand out an expired link.
      const { data: fresh } = await bucket.createSignedUrl(paths.source, FINAL_URL_TTL_SECONDS);
      return json({ status: "skipped", finalUrl: fresh?.signedUrl ?? row.video_url } satisfies RenderFinalResponse);
    }

    // --- Cache: rendered before? ---
    if (row.audio_url === paths.final) {
      const { data: cached } = await bucket.createSignedUrl(paths.final, FINAL_URL_TTL_SECONDS);
      if (cached?.signedUrl) {
        return json({ status: "ready", finalUrl: cached.signedUrl, cached: true } satisfies RenderFinalResponse);
      }
      // File vanished — fall through and render again.
    }

    // --- Inputs ---
    const { data: src } = await bucket.createSignedUrl(paths.source, INPUT_URL_TTL_SECONDS);
    if (!src?.signedUrl) {
      logFailure("source_unavailable");
      return fallback("source_unavailable");
    }

    let overlayUrl: string | null = null;
    if (withGreeting) {
      const { data: ov } = await bucket.createSignedUrl(paths.overlay, INPUT_URL_TTL_SECONDS);
      if (!ov?.signedUrl) return json({ status: "fallback", error: "overlay_missing", message: FALLBACK_MESSAGE }, 409);
      overlayUrl = ov.signedUrl;
    }

    const { data: up, error: upErr } = await bucket.createSignedUploadUrl(paths.final, { upsert: true });
    if (upErr || !up?.signedUrl) {
      logFailure("upload_url_failed");
      return fallback("upload_url_failed");
    }

    const WORKER_URL = Deno.env.get("RENDER_WORKER_URL");
    const WORKER_SECRET = Deno.env.get("RENDER_WORKER_SECRET");
    if (!WORKER_URL || !WORKER_SECRET) {
      logFailure("worker_not_configured");
      return fallback("worker_not_configured");
    }

    const renderRequest = buildRenderRequest({
      supabaseUrl: SUPABASE_URL,
      sourceUrl: src.signedUrl,
      overlayUrl,
      uploadUrl: up.signedUrl,
      audioStyle,
    });

    // --- Render ---
    const started = Date.now();
    let workerRes: Response;
    try {
      workerRes = await fetch(`${WORKER_URL.replace(/\/+$/, "")}/render`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Render-Secret": WORKER_SECRET },
        body: JSON.stringify(renderRequest),
        signal: AbortSignal.timeout(WORKER_TIMEOUT_MS),
      });
    } catch (e) {
      const code = e instanceof DOMException && e.name === "TimeoutError" ? "worker_timeout" : "worker_unreachable";
      logFailure(code, { ms: Date.now() - started });
      return fallback(code);
    }
    if (!workerRes.ok) {
      let workerCode = "unknown";
      try {
        workerCode = String((await workerRes.json())?.error ?? "unknown").slice(0, 64);
      } catch { /* ignore */ }
      logFailure("worker_failed", { status: workerRes.status, workerCode, ms: Date.now() - started });
      return fallback("render_failed");
    }

    // --- Record + return ---
    const { error: updErr } = await admin
      .from("generations")
      .update({ audio_url: paths.final, audio_style: audioStyle })
      .eq("id", generationId);
    if (updErr) logFailure("db_update_failed");

    const { data: fin } = await bucket.createSignedUrl(paths.final, FINAL_URL_TTL_SECONDS);
    if (!fin?.signedUrl) {
      logFailure("final_sign_failed");
      return fallback("final_sign_failed");
    }
    return json({ status: "ready", finalUrl: fin.signedUrl, cached: false } satisfies RenderFinalResponse);
  } catch (e) {
    logFailure("internal", { name: e instanceof Error ? e.name : "unknown" });
    return fallback("internal");
  }
});

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { buildCustomAction, buildPrompt, MOTION_CONFIG, validateCustomPrompt } from "./prompt.ts";
import { buildRunwayBody, buildSuccessBody, resolveModelForUser } from "./model.ts";
import { failAndRefund, REFUNDED_MESSAGES, type RefundClient, type RefundReason } from "../_shared/refund.ts";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  // Set once the credit has been taken, so any later failure can give it back (once).
  let refund: ((reason: RefundReason) => Promise<boolean>) | null = null;

  try {
    // --- Authenticate caller ---
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userId = userData.user.id;

    const RUNWAY_API_KEY = Deno.env.get("RUNWAY_API_KEY");
    if (!RUNWAY_API_KEY) {
      return new Response(JSON.stringify({ error: "RUNWAY_API_KEY is not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { imageUrl, motionStyle, frameStyle, customPrompt, generationId } = await req.json();
    const validGenerationId = typeof generationId === "string" && UUID_RE.test(generationId) ? generationId : null;

    if (!imageUrl || typeof imageUrl !== "string") {
      return new Response(JSON.stringify({ error: "imageUrl is required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate imageUrl originates from this user's own folder in wishwave-uploads.
    const baseUrl = supabaseUrl.replace(/\/$/, "");
    const publicPrefix = `${baseUrl}/storage/v1/object/public/wishwave-uploads/${userId}/`;
    const signedPrefix = `${baseUrl}/storage/v1/object/sign/wishwave-uploads/${userId}/`;
    if (!imageUrl.startsWith(publicPrefix) && !imageUrl.startsWith(signedPrefix)) {
      console.error("runway-generate: rejected imageUrl from disallowed origin:", imageUrl);
      return new Response(JSON.stringify({ error: "imageUrl must be a photo you uploaded in this app" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const isCustom = motionStyle === "custom";
    let customAction: string | undefined;
    if (isCustom) {
      const check = validateCustomPrompt(customPrompt);
      if (!check.ok) {
        return new Response(JSON.stringify({ error: check.error }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      customAction = buildCustomAction(check.prompt);
    }

    const selectedMotion = isCustom
      ? "custom"
      : (typeof motionStyle === "string" && MOTION_CONFIG[motionStyle] ? motionStyle : "wave");
    const selectedFrame = typeof frameStyle === "string" ? frameStyle : "none";

    // --- Consume one credit (atomic, server-side) ---
    const serviceClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: consumed, error: consumeErr } = await serviceClient.rpc("consume_credit", {
      _user_id: userId,
    });
    if (consumeErr) {
      console.error("consume_credit error:", consumeErr);
      return new Response(JSON.stringify({ error: "Could not check credits" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!consumed) {
      return new Response(JSON.stringify({ error: "You're out of GIF credits. Please buy more to continue.", outOfCredits: true }), {
        status: 402,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // From here on the credit is taken. With a generation id the refund is idempotent
    // (status-guarded); old clients without one keep the previous direct refund.
    refund = async (reason) => {
      if (validGenerationId) {
        return failAndRefund(serviceClient as unknown as RefundClient, { generationId: validGenerationId, userId, reason });
      }
      const { error: refundErr } = await serviceClient.rpc("refund_credit", { _user_id: userId });
      if (refundErr) console.error("refund_credit error:", refundErr);
      return !refundErr;
    };

    const prompt = buildPrompt(selectedMotion, selectedFrame, customAction);
    const video = resolveModelForUser(userId, {
      RUNWAY_MODEL: Deno.env.get("RUNWAY_MODEL"),
      RUNWAY_RATIO: Deno.env.get("RUNWAY_RATIO"),
      RUNWAY_TEST_MODEL: Deno.env.get("RUNWAY_TEST_MODEL"),
      RUNWAY_TEST_RATIO: Deno.env.get("RUNWAY_TEST_RATIO"),
      RUNWAY_TEST_USER_IDS: Deno.env.get("RUNWAY_TEST_USER_IDS"),
    });
    console.log(
      `runway-generate: motionStyle=${motionStyle} frameStyle=${selectedFrame} → using=${selectedMotion} promptLen=${prompt.length} model=${video.model} ratio=${video.ratio} estCredits=${video.estimatedCredits}${video.test ? " test=true" : ""}`,
    );

    const response = await fetch("https://api.dev.runwayml.com/v1/image_to_video", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${RUNWAY_API_KEY}`,
        "Content-Type": "application/json",
        "X-Runway-Version": "2024-11-06",
      },
      body: JSON.stringify(buildRunwayBody(video, imageUrl, prompt)),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("Runway API error:", response.status, errorText);

      // Refund the credit since generation didn't actually happen
      await refund("runway_rejected");

      const lowered = errorText.toLowerCase();
      const isProviderOutOfCredits = lowered.includes("credit");
      const userMessage = isProviderOutOfCredits
        ? "Our animation service is temporarily unavailable. Your credit has been refunded — please try again shortly."
        : REFUNDED_MESSAGES.runway_rejected;

      // Return 200 with structured error so the frontend doesn't treat it as a runtime crash
      return new Response(
        JSON.stringify({ error: userMessage, refunded: true, providerUnavailable: isProviderOutOfCredits }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const data = await response.json();

    return new Response(JSON.stringify(buildSuccessBody(data.id, video)), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Error in runway-generate:", error);
    // Credit already taken (e.g. Runway unreachable)? Give it back.
    if (refund && (await refund("unexpected_error"))) {
      return new Response(JSON.stringify({ error: REFUNDED_MESSAGES.unexpected_error, refunded: true }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

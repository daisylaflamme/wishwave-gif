import { useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { MotionStyle, FrameStyle } from "@/lib/constants";
import type { AudioStyle } from "@/lib/music";
import { sanitizeMessage } from "@/lib/greetingOverlay";
import { ensureFinalVideo, type GenerationResult } from "@/lib/finalVideo";
import { functionErrorBody, functionErrorStatus } from "@/lib/functionError";

import { useQueryClient } from "@tanstack/react-query";
import { addSessionGenerationId } from "@/lib/sessionGenerations";

interface GenerationState {
  status: "idle" | "uploading" | "generating_video" | "rendering_final" | "finalizing" | "ready";
  error: string | null;
  result: GenerationResult | null;
}

export function useGeneration() {
  const [state, setState] = useState<GenerationState>({
    status: "idle",
    error: null,
    result: null,
  });
  const queryClient = useQueryClient();
  const refreshCredits = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ["user_credits"] }),
    [queryClient],
  );

  const generate = useCallback(
    async (
      file: File,
      recipientMessage: string,
      motionStyle: MotionStyle,
      audioStyle: AudioStyle,
      frameStyle: FrameStyle = "none",
      customPrompt?: string,
    ) => {
      setState({ status: "uploading", error: null, result: null });
      const message = sanitizeMessage(recipientMessage) || null;

      try {
        // 0. Require auth
        const { data: { session } } = await supabase.auth.getSession();
        if (!session?.user) throw new Error("You must be signed in to generate.");
        const userId = session.user.id;

        // 1. Upload image to storage under the user's folder (RLS-enforced)
        const fileName = `${userId}/${Date.now()}-${file.name}`;
        const { error: uploadError } = await supabase.storage.from("wishwave-uploads").upload(fileName, file);

        if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

        const { data: signedData, error: signedErr } = await supabase
          .storage
          .from("wishwave-uploads")
          .createSignedUrl(fileName, 60 * 60); // 1 hour

        if (signedErr || !signedData?.signedUrl) {
          throw new Error("Could not prepare image for generation");
        }

        const imageUrl = signedData.signedUrl;

        // 2. Create generation record
        const { data: generation, error: insertError } = await supabase
          .from("generations")
          .insert({
            user_id: userId,
            image_url: imageUrl,
            recipient_name: message,
            motion_style: motionStyle,
            audio_style: audioStyle,
            status: "generating_video",
          })
          .select()
          .single();

        if (insertError || !generation) throw new Error("Failed to create generation record");

        addSessionGenerationId(generation.id);

        // 3. Start video generation
        setState((s) => ({ ...s, status: "generating_video" }));

        const videoResponse = await supabase.functions.invoke("runway-generate", {
          body: { imageUrl, motionStyle, frameStyle, customPrompt, generationId: generation.id },
        });

        if (videoResponse.error) {
          // Non-2xx: show the server's own message (e.g. 402 out of credits) and refresh
          // the balance when credits are involved.
          const body = await functionErrorBody(videoResponse.error);
          if (functionErrorStatus(videoResponse.error) === 402 || body?.refunded) refreshCredits();
          if (typeof body?.error === "string") throw new Error(body.error);
          throw new Error(`Video generation failed: ${videoResponse.error.message}`);
        }
        if (videoResponse.data?.error) {
          refreshCredits();
          throw new Error(videoResponse.data.error);
        }

        const { jobId } = videoResponse.data;

        // 4. Poll for video completion
        let videoUrl: string | null = null;
        for (let i = 0; i < 60; i++) {
          await new Promise((r) => setTimeout(r, 5000));

          const pollResponse = await supabase.functions.invoke("runway-poll", {
            body: { jobId, generationId: generation.id },
          });

          if (pollResponse.error) throw new Error(`Polling failed: ${pollResponse.error.message}`);

          if (pollResponse.data.status === "SUCCEEDED") {
            videoUrl = pollResponse.data.videoUrl;
            break;
          } else if (pollResponse.data.status === "FAILED") {
            if (pollResponse.data.refunded) refreshCredits();
            throw new Error(pollResponse.data.error ?? "Video generation failed. Try with a different photo.");
          }
        }

        if (!videoUrl) {
          // Waited 5 minutes: one last poll that either delivers a just-finished video or
          // stops the job and refunds the credit on the server.
          const last = await supabase.functions.invoke("runway-poll", {
            body: { jobId, generationId: generation.id, abandon: true },
          });
          if (!last.error && last.data?.status === "SUCCEEDED" && last.data.videoUrl) {
            videoUrl = last.data.videoUrl;
          } else {
            if (last.data?.refunded) refreshCredits();
            throw new Error(last.data?.error ?? "Video generation timed out");
          }
        }

        // 5. Add music and greeting on the server. A failure here never fails the
        //    generation (and never costs a credit): we fall back to the original.
        setState((s) => ({ ...s, status: "rendering_final" }));
        const base = { generationId: generation.id, videoUrl, recipientMessage: message, audioStyle };
        const { finalUrl, renderError } = await ensureFinalVideo(base, { uploadOverlayFirst: true });

        // 6. Finalize — server-side update happens in runway-poll / render-final
        setState((s) => ({ ...s, status: "finalizing" }));

        queryClient.invalidateQueries({ queryKey: ["generations"] });

        setState({
          status: "ready",
          error: null,
          result: { ...base, finalUrl, renderError },
        });
      } catch (err) {
        const errMessage = err instanceof Error ? err.message : "Something went wrong";
        setState((s) => ({ ...s, status: "idle", error: errMessage }));
      }
    },
    [queryClient, refreshCredits],
  );

  const reset = useCallback(() => {
    setState({ status: "idle", error: null, result: null });
  }, []);

  const setResult = useCallback((result: GenerationResult) => {
    setState({ status: "ready", error: null, result });
  }, []);

  return { ...state, generate, reset, setResult };
}

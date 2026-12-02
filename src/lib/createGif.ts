import { encode } from "modern-gif";
// Vite worker URL — bundled and served as a static asset, runs encoding off main thread.
import gifWorkerUrl from "modern-gif/worker?url";
import { drawGreeting, sanitizeMessage } from "./greetingOverlay";
import { fetchVideoBlob } from "./videoSource";

const GIF_FPS = 10;
const GIF_DURATION_SECONDS = 5;
const FRAME_DELAY = Math.round(1000 / GIF_FPS);
const TOTAL_FRAMES = GIF_DURATION_SECONDS * GIF_FPS; // 50
const MAX_WIDTH = 512;


// Yield to the browser between heavy ops so the UI thread can paint progress.
const yieldToMain = () =>
  new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame !== "undefined") {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });

export async function createGif(
  videoUrl: string,
  overlayText?: string | null,
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const localUrl = await fetchVideoBlob(videoUrl);

  try {
    const video = document.createElement("video");
    video.src = localUrl;
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    // crossOrigin not needed — blob URL is same-origin.

    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error("Failed to load video"));
    });

    // Downscale to MAX_WIDTH while preserving aspect ratio (and keeping even dimensions).
    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const scale = Math.min(1, MAX_WIDTH / srcW);
    const gifWidth = Math.max(2, Math.round((srcW * scale) / 2) * 2);
    const gifHeight = Math.max(2, Math.round((srcH * scale) / 2) * 2);

    // Use OffscreenCanvas when available to keep work off the main canvas pipeline.
    const canvas =
      typeof OffscreenCanvas !== "undefined"
        ? new OffscreenCanvas(gifWidth, gifHeight)
        : Object.assign(document.createElement("canvas"), {
            width: gifWidth,
            height: gifHeight,
          });
    if ("width" in canvas) {
      canvas.width = gifWidth;
      canvas.height = gifHeight;
    }
    const ctx = (canvas as HTMLCanvasElement | OffscreenCanvas).getContext(
      "2d"
    ) as CanvasRenderingContext2D;
    // Lower-quality scaling = faster on mobile and good enough for GIF.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "low";

    const normalizedText = sanitizeMessage(overlayText);
    const hasOverlay = normalizedText.length > 0;

    const frames: { data: Uint8ClampedArray; delay: number }[] = [];

    for (let i = 0; i < TOTAL_FRAMES; i++) {
      const time = i / GIF_FPS;
      // Seek and wait — fast on small downscaled draws.
      await new Promise<void>((resolve, reject) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          video.removeEventListener("error", onErr);
          resolve();
        };
        const onErr = () => {
          video.removeEventListener("seeked", onSeeked);
          video.removeEventListener("error", onErr);
          reject(new Error("Video seek failed"));
        };
        video.addEventListener("seeked", onSeeked);
        video.addEventListener("error", onErr);
        video.currentTime = time;
      });

      ctx.drawImage(video, 0, 0, gifWidth, gifHeight);

      if (hasOverlay) {
        drawGreeting(ctx, normalizedText, gifWidth, gifHeight);
      }

      const imageData = ctx.getImageData(0, 0, gifWidth, gifHeight);
      frames.push({
        data: imageData.data,
        delay: FRAME_DELAY,
      });

      // Capture phase = 0–80% of progress; yield so the UI can repaint.
      onProgress?.(Math.round(((i + 1) / TOTAL_FRAMES) * 80));
      if (i % 3 === 0) await yieldToMain();
    }

    onProgress?.(82);
    await yieldToMain();

    // Encode in a Web Worker so the UI thread stays responsive.
    const output = await encode({
      width: gifWidth,
      height: gifHeight,
      frames: frames.map((f) => ({
        data: f.data.buffer as ArrayBuffer,
        delay: f.delay,
      })),
      maxColors: 128,
      workerUrl: gifWorkerUrl,
    });

    onProgress?.(100);

    return new Blob([output], { type: "image/gif" });
  } finally {
    URL.revokeObjectURL(localUrl);
  }
}

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  RotateCcw,
  Loader2,
  Sparkles,
  Link as LinkIcon,
  Mail,
  Share2,
  CheckCircle2,
  Volume2,
  VolumeX,
  AlertCircle,
  RefreshCw,
} from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { FacebookIcon, InstagramIcon, ShareIconButton, WhatsAppIcon, XIcon } from "@/components/ShareButtons";
import { useResultExport } from "@/hooks/useResultExport";
import { ensureFinalVideo, needsFinalRender, type GenerationResult } from "@/lib/finalVideo";
import { fileLabelFor, renderOverlayPng, sanitizeMessage } from "@/lib/greetingOverlay";
import { MUSIC_CREDIT_SHORT, MUSIC_CREDITS_PATH } from "@/lib/music";
import type { BlobKey } from "@/lib/resultExport";

interface ResultViewProps {
  result: GenerationResult;
  onCreateAnother: () => void;
}

/** Result screen: preview, sound, render state and the download/share controls. Logic lives in useResultExport. */
export function ResultView({ result, onCreateAnother }: ResultViewProps) {
  const { videoUrl, recipientMessage, audioStyle, generationId } = result;
  const message = sanitizeMessage(recipientMessage);
  const hasMessage = message.length > 0;
  const hasMusic = audioStyle !== "none";

  // --- Final video (music + greeting) ---
  const [finalUrl, setFinalUrl] = useState<string | null>(result.finalUrl);
  const [renderError, setRenderError] = useState<string | null>(result.renderError);
  const [rendering, setRendering] = useState(false);

  const runRender = useCallback(async () => {
    setRendering(true);
    setRenderError(null);
    const out = await ensureFinalVideo({ generationId, videoUrl, recipientMessage, audioStyle });
    setFinalUrl(out.finalUrl);
    setRenderError(out.renderError);
    setRendering(false);
  }, [generationId, videoUrl, recipientMessage, audioStyle]);

  // History items arrive without a final URL: fetch the cached one (or render once).
  useEffect(() => {
    if (!result.finalUrl && !result.renderError && needsFinalRender(result)) void runRender();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** True once the preview is playing a file that already contains greeting + music. */
  const finalReady = !!finalUrl;
  const previewSrc = finalUrl ?? videoUrl;


  // --- Preview ---
  const [videoReady, setVideoReady] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [muted, setMuted] = useState(true);
  const [overlayPreviewUrl, setOverlayPreviewUrl] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    setVideoReady(false);
    setVideoError(false);
  }, [previewSrc]);

  // Until the final file exists, show the greeting with the very same renderer on top of the raw video.
  useEffect(() => {
    const v = videoRef.current;
    if (finalReady || !hasMessage || !videoReady || !v?.videoWidth) {
      setOverlayPreviewUrl(null);
      return;
    }
    let url: string | null = null;
    let cancelled = false;
    renderOverlayPng(message, v.videoWidth, v.videoHeight)
      .then((png) => {
        if (cancelled) return;
        url = URL.createObjectURL(png);
        setOverlayPreviewUrl(url);
      })
      .catch(() => setOverlayPreviewUrl(null));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [finalReady, hasMessage, videoReady, message]);

  const toggleSound = () => {
    const v = videoRef.current;
    if (!v) return;
    const next = !muted;
    v.muted = next;
    setMuted(next);
    if (!next) void v.play().catch(() => undefined);
  };


  const {
    exporting,
    errors,
    handleDownload,
    handleCopyLink,
    handleWhatsApp,
    handleFacebook,
    handleX,
    handleEmail,
    handleInstagram,
    handleNativeShare,
    canNativeShare,
    exportLabel,
  } = useResultExport({ videoUrl, finalUrl, message, fileLabel: fileLabelFor(recipientMessage) });

  const busy = !!exporting || rendering;
  const videoLabel = hasMusic ? "Video with music" : "Video";
  const spinnerOr = (key: BlobKey) =>
    exporting === key ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />;

  return (
    <div className="max-w-lg mx-auto space-y-6">
      {/* Success banner */}
      {videoReady && (
        <div className="flex items-center justify-center gap-2 text-sm font-medium text-foreground animate-in fade-in slide-in-from-top-2 duration-500">
          <CheckCircle2 className="h-4 w-4 text-primary" />
          Your animation is ready
        </div>
      )}

      {/* Rendering status for screen readers (history items render here, not in the progress overlay) */}
      <p role="status" aria-live="polite" className="sr-only">
        {rendering ? "Adding music and greeting…" : finalReady && needsFinalRender(result) ? "Music and greeting added." : ""}
      </p>

      {/* Preview */}
      <div className="relative rounded-2xl overflow-hidden shadow-2xl border border-primary/10 bg-muted min-h-[200px] flex items-center justify-center">
        {videoReady && !videoError && (
          <span className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-background/85 backdrop-blur px-2 py-0.5 text-[10px] font-medium text-foreground border border-border shadow-sm">
            <Sparkles className="h-3 w-3 text-primary" />
            AI-generated
          </span>
        )}

        {!videoError ? (
          <>
            <video
              ref={videoRef}
              src={previewSrc}
              data-testid="result-video"
              data-final={finalReady ? "true" : "false"}
              autoPlay
              loop
              muted={muted}
              playsInline
              preload="auto"
              onLoadedData={() => setVideoReady(true)}
              onError={() => setVideoError(true)}
              className={`w-full ${videoReady ? "block" : "hidden"}`}
            />
            {!videoReady && (
              <div className="p-8 text-center space-y-3">
                <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
                <p className="text-sm text-muted-foreground">Loading preview…</p>
              </div>
            )}
          </>
        ) : (
          <div className="p-6 text-center space-y-2">
            <p className="text-sm text-destructive font-medium">Couldn't load preview</p>
            <p className="text-xs text-muted-foreground">
              The video link may have expired. Try creating a new one.
            </p>
          </div>
        )}

        {/* Same pixels as the final MP4, shown until the final file is ready */}
        {videoReady && !videoError && overlayPreviewUrl && (
          <img
            src={overlayPreviewUrl}
            alt=""
            aria-hidden
            className="pointer-events-none absolute inset-0 z-10 h-full w-full"
          />
        )}

        {/* Sound toggle: video always starts muted, never autoplays with sound */}
        {videoReady && !videoError && finalReady && hasMusic && (
          <button
            type="button"
            onClick={toggleSound}
            className="absolute bottom-2 right-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-background/90 backdrop-blur px-3 py-1.5 text-xs font-medium text-foreground border border-border shadow-sm hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
            <span>{muted ? "Turn sound on" : "Turn sound off"}</span>
          </button>
        )}

        {rendering && videoReady && (
          <span className="absolute top-2 right-2 z-10 inline-flex items-center gap-1 rounded-full bg-background/85 backdrop-blur px-2 py-0.5 text-[10px] font-medium text-foreground border border-border shadow-sm">
            <Loader2 className="h-3 w-3 animate-spin text-primary" aria-hidden />
            Adding music and greeting…
          </span>
        )}
      </div>

      {hasMusic && finalReady && (
        <p className="text-[11px] text-muted-foreground text-center -mt-3">
          <Link to={MUSIC_CREDITS_PATH} className="inline-flex min-h-[24px] items-center underline underline-offset-2 hover:text-foreground">
            {MUSIC_CREDIT_SHORT}
          </Link>
        </p>
      )}

      {/* Render failed → offer the original, clearly labelled */}
      {renderError && !rendering && (
        <div
          role="alert"
          className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-foreground space-y-3"
        >
          <div className="flex gap-2">
            <AlertCircle className="h-4 w-4 text-destructive shrink-0 mt-0.5" aria-hidden />
            <p>{renderError}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <Button variant="outline" size="sm" className="gap-2" onClick={() => handleDownload("original")} disabled={busy || videoError}>
              {spinnerOr("original")}
              {exportLabel("original", "Download original video (no music or greeting)")}
            </Button>
            <Button variant="ghost" size="sm" className="gap-2" onClick={runRender} disabled={busy}>
              <RefreshCw className="h-4 w-4" aria-hidden />
              Try again
            </Button>
          </div>
          {errors.original && <p className="text-[11px] text-destructive">{errors.original}</p>}
        </div>
      )}

      {/* Downloads */}
      <div className="space-y-2.5">
        <h2 className="text-sm font-semibold text-foreground text-center">Download your 3 files</h2>
        <Button
          onClick={() => handleDownload("mp4")}
          disabled={busy || videoError || !finalReady}
          className="w-full gap-2"
          size="lg"
        >
          {rendering ? <Loader2 className="h-4 w-4 animate-spin" /> : spinnerOr("mp4")}
          {rendering ? "Adding music and greeting…" : exportLabel("mp4", videoLabel)}
        </Button>
        {errors.mp4 && <p className="text-[11px] text-destructive text-center">{errors.mp4}</p>}

        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={() => handleDownload("webp")} disabled={busy || videoError} className="gap-2">
            {spinnerOr("webp")}
            {exportLabel("webp", "WebP")}
          </Button>
          <Button variant="outline" onClick={() => handleDownload("gif")} disabled={busy || videoError} className="gap-2">
            {spinnerOr("gif")}
            {exportLabel("gif", "GIF")}
          </Button>
        </div>
        {errors.webp && <p className="text-[11px] text-destructive text-center">{errors.webp}</p>}
        {errors.gif && <p className="text-[11px] text-destructive text-center">{errors.gif}</p>}

        <p className="text-[11px] text-muted-foreground text-center pt-1.5">
          {hasMusic ? "Only the video has music" : "All three are silent"}
          {hasMessage ? ". Your message is on all three." : "."}
        </p>
      </div>

      <div className="flex justify-center">
        <Button variant="ghost" onClick={onCreateAnother} className="gap-2">
          <RotateCcw className="h-4 w-4" />
          Create Another
        </Button>
      </div>

      {/* Share section */}
      {videoReady && !videoError && (
        <div className="rounded-2xl border border-border bg-card/50 p-5 space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground">Share your animation</h3>
            {canNativeShare && (
              <button
                onClick={handleNativeShare}
                disabled={busy}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                aria-label="More share options"
              >
                <Share2 className="h-3.5 w-3.5" />
                More
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3">
            <ShareIconButton label="WhatsApp" onClick={handleWhatsApp} icon={<WhatsAppIcon />} disabled={rendering} />
            <ShareIconButton label="Facebook" onClick={handleFacebook} icon={<FacebookIcon />} disabled={rendering} />
            <ShareIconButton label="X" onClick={handleX} icon={<XIcon />} disabled={rendering} />
            <ShareIconButton label="Instagram" onClick={handleInstagram} icon={<InstagramIcon />} disabled={busy} />
            <ShareIconButton label="Email" onClick={handleEmail} icon={<Mail className="h-4 w-4" />} disabled={rendering} />
            <ShareIconButton label="Copy link" onClick={handleCopyLink} icon={<LinkIcon className="h-4 w-4" />} disabled={rendering} />
          </div>

          <p className="text-[11px] text-muted-foreground text-center pt-1">
            Sharing uses the MP4 video — works in iMessage, WhatsApp, X, and Instagram.
          </p>
        </div>
      )}
    </div>
  );
}

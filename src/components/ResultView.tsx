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
import { createGif } from "@/lib/createGif";
import { createWebp } from "@/lib/createWebp";
import { toast } from "sonner";
import { isNativeApp, nativeShare, openExternal, saveToDevice } from "@/lib/platform";
import { ensureFinalVideo, needsFinalRender, type GenerationResult } from "@/lib/finalVideo";
import { fileLabelFor, renderOverlayPng, sanitizeMessage } from "@/lib/greetingOverlay";
import { MUSIC_CREDIT_SHORT, MUSIC_CREDITS_PATH } from "@/lib/music";

interface ResultViewProps {
  result: GenerationResult;
  onCreateAnother: () => void;
}

type ExportFormat = "mp4" | "webp" | "gif";
/** "mp4" = final video (music + greeting); "original" = raw Runway video. */
type BlobKey = "mp4" | "original" | "webp" | "gif";

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  mp4: "video/mp4",
  webp: "image/webp",
  gif: "image/gif",
};

const SHARE_TEXT = "Check out my AI-generated GifSpark animation ✨";

// Brand icons (inline SVG, sized 16px)
const WhatsAppIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M.057 24l1.687-6.163a11.867 11.867 0 0 1-1.587-5.946C.16 5.335 5.495 0 12.05 0a11.82 11.82 0 0 1 8.413 3.488 11.82 11.82 0 0 1 3.48 8.414c-.003 6.557-5.338 11.892-11.893 11.892a11.9 11.9 0 0 1-5.688-1.448L.057 24zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884a9.86 9.86 0 0 0 1.51 5.26L3.7 19.05l3.954-1.057zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.149-.174.198-.298.298-.496.099-.198.05-.372-.025-.521-.074-.149-.669-1.611-.916-2.206-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.625.712.227 1.36.195 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413z"/>
  </svg>
);
const FacebookIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
  </svg>
);
const XIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
  </svg>
);
const InstagramIcon = () => (
  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="2" y="2" width="20" height="20" rx="5"/>
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/>
    <line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>
  </svg>
);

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

  // --- Blob cache: nothing is fetched/encoded until the user asks ---
  const [cache, setCache] = useState<Partial<Record<BlobKey, Blob>>>({});
  const [exporting, setExporting] = useState<BlobKey | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<BlobKey, string>>>({});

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

  const fileLabel = fileLabelFor(recipientMessage);
  const filenameFor = (format: ExportFormat, original = false) =>
    `gifspark-${fileLabel}${original ? "-original" : ""}.${format}`;

  const downloadBlob = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  async function fetchMp4(url: string): Promise<Blob> {
    const res = await fetch(url);
    if (!res.ok) {
      if (res.status === 400 || res.status === 401 || res.status === 403 || res.status === 410) {
        throw new Error("This video link has expired. Please regenerate from a fresh creation.");
      }
      throw new Error(`Couldn't download the video (status ${res.status}).`);
    }
    const blob = await res.blob();
    return blob.type === MIME_BY_FORMAT.mp4 ? blob : new Blob([blob], { type: MIME_BY_FORMAT.mp4 });
  }

  /** Ensure we have a blob for the requested output (fetch/encode lazily, cache afterwards). */
  const ensureBlob = async (key: BlobKey): Promise<Blob | null> => {
    const cached = cache[key];
    if (cached) return cached;
    if (exporting) {
      toast.info("Already preparing a download — hang tight.");
      return null;
    }
    if (key === "mp4" && !finalUrl) return null;

    setExporting(key);
    setExportProgress(0);
    setErrors((prev) => ({ ...prev, [key]: undefined }));
    try {
      let blob: Blob;
      if (key === "mp4") blob = await fetchMp4(finalUrl!);
      else if (key === "original") blob = await fetchMp4(videoUrl);
      else if (key === "webp") blob = await createWebp(videoUrl, message, setExportProgress);
      else blob = await createGif(videoUrl, message, setExportProgress);
      setCache((prev) => ({ ...prev, [key]: blob }));
      return blob;
    } catch (err) {
      console.error(`${key} export failed:`, err);
      const raw = err instanceof Error ? err.message : String(err);
      const isWasmError = /WebAssembly|wasm|CompileError|magic word|Aborted\(/i.test(raw);
      let friendly: string;
      if (key === "webp" && isWasmError) friendly = "Animated WebP is temporarily unavailable. Try GIF or the video instead.";
      else if (key === "gif" && isWasmError) friendly = "GIF export is temporarily unavailable. Try WebP or the video instead.";
      else if (key === "mp4" || key === "original")
        friendly = raw.startsWith("Couldn't") || raw.startsWith("This video") ? raw : "Couldn't prepare the video. Please try again.";
      else friendly = `Couldn't prepare ${key.toUpperCase()}. Try a different format.`;
      setErrors((prev) => ({ ...prev, [key]: friendly }));
      toast.error(friendly);
      return null;
    } finally {
      setExporting(null);
      setExportProgress(0);
    }
  };

  const formatOf = (key: BlobKey): ExportFormat => (key === "original" ? "mp4" : key);

  const saveOrShare = async (blob: Blob, key: BlobKey) => {
    const format = formatOf(key);
    const filename = filenameFor(format, key === "original");
    if (isNativeApp()) {
      const uri = await saveToDevice(blob, filename);
      if (uri) {
        toast.success("Saved to Files", {
          description: "Tap Share to send it anywhere.",
          action: { label: "Share", onClick: () => shareBlob(blob, key) },
        });
        return;
      }
      await shareBlob(blob, key);
      return;
    }
    downloadBlob(blob, filename);
  };

  const handleDownload = async (key: BlobKey) => {
    const blob = await ensureBlob(key);
    if (blob) await saveOrShare(blob, key);
  };

  /** Best video to share right now: the final one, or the original if rendering failed. */
  const shareKey: BlobKey = finalUrl ? "mp4" : "original";
  const shareUrl = finalUrl ?? videoUrl;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Try again.");
    }
  };

  const openShare = (url: string) => {
    if (isNativeApp()) {
      openExternal(url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer,width=600,height=600");
  };

  const handleWhatsApp = () =>
    openShare(`https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${shareUrl}`)}`);
  const handleFacebook = () =>
    openShare(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`);
  const handleX = () =>
    openShare(
      `https://twitter.com/intent/tweet?text=${encodeURIComponent(SHARE_TEXT)}&url=${encodeURIComponent(shareUrl)}`,
    );
  const handleEmail = () => {
    const mailto = `mailto:?subject=${encodeURIComponent("My GifSpark animation")}&body=${encodeURIComponent(`${SHARE_TEXT}\n\n${shareUrl}`)}`;
    if (isNativeApp()) openExternal(mailto);
    else window.location.href = mailto;
  };

  /** Save the video to the device (Instagram supports MP4 natively for Reels/Stories). */
  const handleInstagram = async () => {
    const blob = await ensureBlob(shareKey);
    if (!blob) return;
    const filename = filenameFor("mp4", shareKey === "original");
    if (isNativeApp()) await saveToDevice(blob, filename);
    else downloadBlob(blob, filename);
    toast("Saved! Now upload it to Instagram", {
      description: "Open Instagram and post your video as a Reel or Story.",
    });
  };

  const shareBlob = async (blob: Blob, key: BlobKey) => {
    const format = formatOf(key);
    const filename = filenameFor(format, key === "original");
    if (isNativeApp()) {
      const ok = await nativeShare({ blob, filename, title: "GifSpark animation", text: SHARE_TEXT });
      if (!ok) await handleCopyLink();
      return;
    }
    try {
      const file = new File([blob], filename, { type: MIME_BY_FORMAT[format] });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "GifSpark animation", text: SHARE_TEXT });
      } else if (navigator.share) {
        await navigator.share({ title: "GifSpark animation", text: SHARE_TEXT, url: shareUrl });
      } else {
        await handleCopyLink();
      }
    } catch {
      // user dismissed — silent
    }
  };

  const handleNativeShare = async () => {
    const blob = await ensureBlob(shareKey);
    if (blob) await shareBlob(blob, shareKey);
  };

  const canNativeShare = isNativeApp() || (typeof navigator !== "undefined" && "share" in navigator);
  const busy = !!exporting || rendering;

  const videoLabel = hasMusic ? "Download video with music" : "Download video";
  const exportLabel = (key: BlobKey, base: string) => {
    if (exporting !== key) return base;
    if (key === "mp4" || key === "original") return "Downloading…";
    return `Encoding ${key.toUpperCase()}… ${exportProgress}%`;
  };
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
            aria-pressed={!muted}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            className="absolute bottom-2 right-2 z-20 inline-flex items-center gap-1.5 rounded-full bg-background/90 backdrop-blur px-3 py-1.5 text-xs font-medium text-foreground border border-border shadow-sm hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {muted ? <VolumeX className="h-4 w-4" aria-hidden /> : <Volume2 className="h-4 w-4" aria-hidden />}
            <span>{muted ? "Sound off" : "Sound on"}</span>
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
          <Link to={MUSIC_CREDITS_PATH} className="underline underline-offset-2 hover:text-foreground">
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
            {exportLabel("webp", "Animated WebP")}
          </Button>
          <Button variant="outline" onClick={() => handleDownload("gif")} disabled={busy || videoError} className="gap-2">
            {spinnerOr("gif")}
            {exportLabel("gif", "GIF")}
          </Button>
        </div>
        {errors.webp && <p className="text-[11px] text-destructive text-center">{errors.webp}</p>}
        {errors.gif && <p className="text-[11px] text-destructive text-center">{errors.gif}</p>}

        <p className="text-[11px] text-muted-foreground text-center pt-1.5">
          The video has {hasMusic ? "music and " : ""}your greeting. WebP and GIF loop silently (no sound) with the same greeting.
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
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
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

function ShareIconButton({
  label,
  icon,
  onClick,
  disabled,
}: {
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      className="group flex flex-col items-center gap-1.5 focus:outline-none disabled:opacity-50"
    >
      <span className="h-11 w-11 rounded-full border border-border bg-background flex items-center justify-center text-foreground/80 group-hover:bg-primary group-hover:text-primary-foreground group-hover:border-primary transition-colors shadow-sm">
        {icon}
      </span>
      <span className="text-[10px] text-muted-foreground group-hover:text-foreground transition-colors">
        {label}
      </span>
    </button>
  );
}

import { useState } from "react";
import { toast } from "sonner";
import { createGif } from "@/lib/createGif";
import { createWebp } from "@/lib/createWebp";
import { isNativeApp, nativeShare, openExternal, saveToDevice } from "@/lib/platform";
import {
  type BlobKey,
  downloadBlob,
  exportButtonLabel,
  fetchMp4,
  filenameFor,
  formatOf,
  friendlyExportError,
  MIME_BY_FORMAT,
  SHARE_TEXT,
  SHARE_TITLE,
  shareLinks,
  shareTarget,
} from "@/lib/resultExport";

interface Options {
  /** Original Runway video. */
  videoUrl: string;
  /** Final MP4 with music + greeting, once rendered. */
  finalUrl: string | null;
  /** Sanitized greeting, drawn into WebP/GIF. */
  message: string;
  /** Filename-safe label, e.g. "happy-birthday". */
  fileLabel: string;
}

/**
 * Download / save / share logic for the result screen. Nothing is fetched or
 * encoded until the user asks; results are cached so repeated downloads are instant.
 */
export function useResultExport({ videoUrl, finalUrl, message, fileLabel }: Options) {
  const [cache, setCache] = useState<Partial<Record<BlobKey, Blob>>>({});
  const [exporting, setExporting] = useState<BlobKey | null>(null);
  const [exportProgress, setExportProgress] = useState(0);
  const [errors, setErrors] = useState<Partial<Record<BlobKey, string>>>({});

  const nameFor = (key: BlobKey) => filenameFor(fileLabel, formatOf(key), key === "original");
  const { key: shareKey, url: shareUrl } = shareTarget(finalUrl, videoUrl);
  const links = shareLinks(shareUrl);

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
      const friendly = friendlyExportError(key, err);
      setErrors((prev) => ({ ...prev, [key]: friendly }));
      toast.error(friendly);
      return null;
    } finally {
      setExporting(null);
      setExportProgress(0);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Try again.");
    }
  };

  const shareBlob = async (blob: Blob, key: BlobKey) => {
    const filename = nameFor(key);
    if (isNativeApp()) {
      const ok = await nativeShare({ blob, filename, title: SHARE_TITLE, text: SHARE_TEXT });
      if (!ok) await handleCopyLink();
      return;
    }
    try {
      const file = new File([blob], filename, { type: MIME_BY_FORMAT[formatOf(key)] });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: SHARE_TITLE, text: SHARE_TEXT });
      } else if (navigator.share) {
        await navigator.share({ title: SHARE_TITLE, text: SHARE_TEXT, url: shareUrl });
      } else {
        await handleCopyLink();
      }
    } catch {
      // user dismissed — silent
    }
  };

  const saveOrShare = async (blob: Blob, key: BlobKey) => {
    const filename = nameFor(key);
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

  const openShare = (url: string) => {
    if (isNativeApp()) {
      openExternal(url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer,width=600,height=600");
  };

  const handleEmail = () => {
    if (isNativeApp()) openExternal(links.email);
    else window.location.href = links.email;
  };

  /** Save the video to the device (Instagram supports MP4 natively for Reels/Stories). */
  const handleInstagram = async () => {
    const blob = await ensureBlob(shareKey);
    if (!blob) return;
    const filename = nameFor(shareKey);
    if (isNativeApp()) await saveToDevice(blob, filename);
    else downloadBlob(blob, filename);
    toast("Saved! Now upload it to Instagram", {
      description: "Open Instagram and post your video as a Reel or Story.",
    });
  };

  const handleNativeShare = async () => {
    const blob = await ensureBlob(shareKey);
    if (blob) await shareBlob(blob, shareKey);
  };

  return {
    exporting,
    exportProgress,
    errors,
    ensureBlob,
    handleDownload,
    handleCopyLink,
    handleWhatsApp: () => openShare(links.whatsapp),
    handleFacebook: () => openShare(links.facebook),
    handleX: () => openShare(links.x),
    handleEmail,
    handleInstagram,
    handleNativeShare,
    canNativeShare: isNativeApp() || (typeof navigator !== "undefined" && "share" in navigator),
    exportLabel: (key: BlobKey, base: string) => exportButtonLabel(key, exporting, exportProgress, base),
  };
}

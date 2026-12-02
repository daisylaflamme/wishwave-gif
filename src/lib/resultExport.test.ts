// @vitest-environment node
// Pure helpers: run in Node so Blob/Response come from one implementation (jsdom's Blob
// can't wrap Node's Blob, which made results differ between Node 22 and 24).
import { describe, expect, it, vi } from "vitest";
import {
  EXPIRED_MESSAGE,
  exportButtonLabel,
  fetchMp4,
  filenameFor,
  formatOf,
  friendlyExportError,
  SHARE_TEXT,
  shareLinks,
  shareTarget,
} from "./resultExport";

const response = (status: number, body = "x", type = "video/mp4") =>
  new Response(body, { status, headers: { "content-type": type } });

describe("filenames and formats", () => {
  it("builds gifspark-<label>[-original].<ext>", () => {
    expect(filenameFor("happy-birthday", "mp4")).toBe("gifspark-happy-birthday.mp4");
    expect(filenameFor("happy-birthday", "mp4", true)).toBe("gifspark-happy-birthday-original.mp4");
    expect(filenameFor("greeting", "gif")).toBe("gifspark-greeting.gif");
  });
  it("the original video is an MP4", () => {
    expect(formatOf("original")).toBe("mp4");
    expect(formatOf("webp")).toBe("webp");
  });
});

describe("fetchMp4", () => {
  it("returns an MP4 blob, retyping octet-stream responses", async () => {
    const blob = await fetchMp4("u", vi.fn(async () => response(200, "abc", "application/octet-stream")));
    expect(blob.type).toBe("video/mp4");
    expect(blob.size).toBe(3);
  });
  it.each([400, 401, 403, 410])("treats %i as an expired link", async (status) => {
    await expect(fetchMp4("u", vi.fn(async () => response(status)))).rejects.toThrow(EXPIRED_MESSAGE);
  });
  it("reports other failures with the status", async () => {
    await expect(fetchMp4("u", vi.fn(async () => response(500)))).rejects.toThrow("Couldn't download the video (status 500).");
  });
});

describe("friendlyExportError", () => {
  it("explains WebAssembly failures per format", () => {
    expect(friendlyExportError("webp", new Error("CompileError: wasm validation"))).toMatch(/WebP is temporarily unavailable/);
    expect(friendlyExportError("gif", new Error("Aborted(OOM)"))).toMatch(/GIF export is temporarily unavailable/);
  });
  it("passes through video messages that are already friendly", () => {
    expect(friendlyExportError("mp4", new Error(EXPIRED_MESSAGE))).toBe(EXPIRED_MESSAGE);
    expect(friendlyExportError("original", new Error("Couldn't download the video (status 500)."))).toMatch(/status 500/);
  });
  it("hides technical messages", () => {
    expect(friendlyExportError("mp4", new TypeError("Failed to fetch"))).toBe("Couldn't prepare the video. Please try again.");
    expect(friendlyExportError("gif", "boom")).toBe("Couldn't prepare GIF. Try a different format.");
  });
});

describe("sharing", () => {
  it("shares the final video, or the original if rendering failed", () => {
    expect(shareTarget("https://f", "https://o")).toEqual({ key: "mp4", url: "https://f" });
    expect(shareTarget(null, "https://o")).toEqual({ key: "original", url: "https://o" });
  });
  it("encodes the URL into each share link", () => {
    const url = "https://x.supabase.co/v.mp4?token=a&b=c";
    const links = shareLinks(url);
    expect(links.whatsapp).toBe(`https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT} ${url}`)}`);
    expect(links.facebook).toContain(`u=${encodeURIComponent(url)}`);
    expect(links.x).toContain(`&url=${encodeURIComponent(url)}`);
    expect(links.email.startsWith("mailto:?subject=My%20GifSpark%20animation&body=")).toBe(true);
    expect(decodeURIComponent(links.email)).toContain(url);
  });
});

describe("exportButtonLabel", () => {
  it("shows progress only for the format being exported", () => {
    expect(exportButtonLabel("gif", null, 0, "GIF")).toBe("GIF");
    expect(exportButtonLabel("gif", "webp", 40, "GIF")).toBe("GIF");
    expect(exportButtonLabel("gif", "gif", 40, "GIF")).toBe("Encoding GIF… 40%");
    expect(exportButtonLabel("mp4", "mp4", 0, "Download video")).toBe("Downloading…");
  });
});

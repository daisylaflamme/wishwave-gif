import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const platform = { native: false, saveToDevice: vi.fn(), nativeShare: vi.fn(), openExternal: vi.fn() };
vi.mock("@/lib/platform", () => ({
  isNativeApp: () => platform.native,
  saveToDevice: (...a: unknown[]) => platform.saveToDevice(...a),
  nativeShare: (...a: unknown[]) => platform.nativeShare(...a),
  openExternal: (...a: unknown[]) => platform.openExternal(...a),
}));
const createGif = vi.fn();
const createWebp = vi.fn();
vi.mock("@/lib/createGif", () => ({ createGif: (...a: unknown[]) => createGif(...a) }));
vi.mock("@/lib/createWebp", () => ({ createWebp: (...a: unknown[]) => createWebp(...a) }));
const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { info: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
const downloads: string[] = [];
vi.mock("@/lib/resultExport", async (orig) => ({
  ...(await orig<typeof import("@/lib/resultExport")>()),
  downloadBlob: (_b: Blob, name: string) => downloads.push(name),
}));

import { useResultExport } from "./useResultExport";

const mp4 = () => new Response("mp4", { status: 200, headers: { "content-type": "video/mp4" } });
const opts = { videoUrl: "https://x/raw.mp4", finalUrl: "https://x/final.mp4", message: "Hi", fileLabel: "hi" };

describe("useResultExport", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    vi.clearAllMocks();
    downloads.length = 0;
    platform.native = false;
    fetchMock = vi.fn(async () => mp4());
    vi.stubGlobal("fetch", fetchMock);
  });

  it("downloads the final MP4 once and serves repeats from the cache", async () => {
    const { result } = renderHook(() => useResultExport(opts));
    await act(() => result.current.handleDownload("mp4"));
    await act(() => result.current.handleDownload("mp4"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("https://x/final.mp4");
    expect(downloads).toEqual(["gifspark-hi.mp4", "gifspark-hi.mp4"]);
  });

  it("the original video uses its own URL and filename", async () => {
    const { result } = renderHook(() => useResultExport({ ...opts, finalUrl: null }));
    await act(() => result.current.handleDownload("original"));
    expect(fetchMock).toHaveBeenCalledWith("https://x/raw.mp4");
    expect(downloads).toEqual(["gifspark-hi-original.mp4"]);
  });

  it("does nothing for the final MP4 before it exists", async () => {
    const { result } = renderHook(() => useResultExport({ ...opts, finalUrl: null }));
    let blob: Blob | null = new Blob();
    await act(async () => { blob = await result.current.ensureBlob("mp4"); });
    expect(blob).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("encodes GIF/WebP from the original video with the greeting, reporting progress", async () => {
    let report: ((p: number) => void) | undefined;
    let finish: (b: Blob) => void = () => {};
    createGif.mockImplementation((_url: string, _msg: string, onProgress: (p: number) => void) => {
      report = onProgress;
      return new Promise<Blob>((r) => (finish = r));
    });
    const { result } = renderHook(() => useResultExport(opts));
    let pending!: Promise<void>;
    act(() => { pending = result.current.handleDownload("gif"); });
    act(() => report?.(40));
    expect(result.current.exporting).toBe("gif");
    expect(result.current.exportLabel("gif", "GIF")).toBe("Encoding GIF… 40%");
    expect(createGif).toHaveBeenCalledWith("https://x/raw.mp4", "Hi", expect.any(Function));

    // A second export while one is running is refused politely.
    await act(async () => { await result.current.ensureBlob("webp"); });
    expect(toast.info).toHaveBeenCalledWith("Already preparing a download — hang tight.");
    expect(createWebp).not.toHaveBeenCalled();

    await act(async () => { finish(new Blob(["gif"], { type: "image/gif" })); await pending; });
    expect(result.current.exporting).toBeNull();
    expect(downloads).toEqual(["gifspark-hi.gif"]);
  });

  it("shows a friendly error per format and keeps it for the UI", async () => {
    createWebp.mockRejectedValue(new Error("CompileError: wasm"));
    fetchMock.mockResolvedValue(new Response("", { status: 403 }));
    const { result } = renderHook(() => useResultExport(opts));
    await act(() => result.current.handleDownload("webp"));
    await act(() => result.current.handleDownload("mp4"));
    expect(result.current.errors.webp).toMatch(/WebP is temporarily unavailable/);
    expect(result.current.errors.mp4).toMatch(/link has expired/);
    expect(toast.error).toHaveBeenCalledTimes(2);
    expect(downloads).toEqual([]);
  });

  it("native app: saves to Files instead of downloading", async () => {
    platform.native = true;
    platform.saveToDevice.mockResolvedValue("file:///gifspark-hi.mp4");
    const { result } = renderHook(() => useResultExport(opts));
    await act(() => result.current.handleDownload("mp4"));
    // Check the saved file by content type/size, not by Blob class (Node's and jsdom's differ).
    const [saved, name] = platform.saveToDevice.mock.calls[0];
    expect(name).toBe("gifspark-hi.mp4");
    expect((saved as Blob).type).toBe("video/mp4");
    expect((saved as Blob).size).toBe(3);
    expect(toast.success).toHaveBeenCalledWith("Saved to Files", expect.anything());
    expect(downloads).toEqual([]);
  });

  it("native app: falls back to the share sheet when saving fails", async () => {
    platform.native = true;
    platform.saveToDevice.mockResolvedValue(null);
    platform.nativeShare.mockResolvedValue(true);
    const { result } = renderHook(() => useResultExport(opts));
    await act(() => result.current.handleDownload("mp4"));
    expect(platform.nativeShare).toHaveBeenCalledWith(expect.objectContaining({ filename: "gifspark-hi.mp4" }));
  });

  it("share links use the final video, or the original after a failed render", () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { result, rerender } = renderHook((p) => useResultExport(p), { initialProps: opts });
    result.current.handleWhatsApp();
    expect(open.mock.calls[0][0]).toContain(encodeURIComponent("https://x/final.mp4"));
    rerender({ ...opts, finalUrl: null });
    result.current.handleX();
    expect(open.mock.calls[1][0]).toContain(encodeURIComponent("https://x/raw.mp4"));

    platform.native = true;
    result.current.handleFacebook();
    expect(platform.openExternal).toHaveBeenCalledWith(expect.stringContaining("facebook.com/sharer"));
  });

  it("copy link copies the share URL", async () => {
    const writeText = vi.fn(async () => {});
    Object.assign(navigator, { clipboard: { writeText } });
    const { result } = renderHook(() => useResultExport(opts));
    await act(() => result.current.handleCopyLink());
    expect(writeText).toHaveBeenCalledWith("https://x/final.mp4");
    expect(toast.success).toHaveBeenCalledWith("Link copied");
  });
});

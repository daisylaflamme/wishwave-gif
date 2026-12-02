import { describe, expect, it } from "vitest";
import {
  absoluteStorageUrl,
  buildRenderRequest,
  hasGreeting,
  needsRender,
  normalizeAudioStyle,
  storagePaths,
} from "./lib";

const SB = "https://abc.supabase.co";
const U = "11111111-2222-3333-4444-555555555555";
const G = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const signed = (p: string) => `${SB}/storage/v1/object/sign/wishwave-generated/${p}?token=x`;
const upload = `${SB}/storage/v1/object/upload/sign/wishwave-generated/${U}/${G}.final.mp4?token=y`;

describe("buildRenderRequest", () => {
  it("builds a worker body with only signed URLs and the style enum", () => {
    const req = buildRenderRequest({
      supabaseUrl: SB,
      sourceUrl: signed(`${U}/${G}.mp4`),
      overlayUrl: signed(`${U}/${G}.overlay.png`),
      uploadUrl: upload,
      audioStyle: "cheerful",
    });
    expect(req).toEqual({
      sourceUrl: signed(`${U}/${G}.mp4`),
      overlayUrl: signed(`${U}/${G}.overlay.png`),
      uploadUrl: upload,
      audioStyle: "cheerful",
    });
    expect(Object.keys(req).sort()).toEqual(["audioStyle", "overlayUrl", "sourceUrl", "uploadUrl"]);
  });

  it("whitelists the audio style", () => {
    const base = { supabaseUrl: SB, sourceUrl: signed("a"), overlayUrl: signed("b"), uploadUrl: upload };
    expect(buildRenderRequest({ ...base, audioStyle: "static" }).audioStyle).toBe("none");
    expect(buildRenderRequest({ ...base, audioStyle: "x; rm -rf /" }).audioStyle).toBe("none");
  });

  it("makes relative signed URLs absolute", () => {
    const req = buildRenderRequest({
      supabaseUrl: SB,
      sourceUrl: "/object/sign/wishwave-generated/a.mp4?token=1",
      overlayUrl: null,
      uploadUrl: "/object/upload/sign/wishwave-generated/a.final.mp4?token=2",
      audioStyle: "chill",
    });
    expect(req.sourceUrl).toBe(`${SB}/storage/v1/object/sign/wishwave-generated/a.mp4?token=1`);
    expect(req.uploadUrl).toBe(`${SB}/storage/v1/object/upload/sign/wishwave-generated/a.final.mp4?token=2`);
  });

  it("rejects URLs outside our storage", () => {
    expect(() =>
      buildRenderRequest({ supabaseUrl: SB, sourceUrl: "https://evil.example/x", overlayUrl: null, uploadUrl: upload, audioStyle: "chill" }),
    ).toThrow(/sourceUrl/);
    expect(() =>
      buildRenderRequest({ supabaseUrl: SB, sourceUrl: signed("a"), overlayUrl: null, uploadUrl: signed("a"), audioStyle: "chill" }),
    ).toThrow(/uploadUrl/);
  });

  it("refuses to build a request when there is nothing to add", () => {
    expect(() =>
      buildRenderRequest({ supabaseUrl: SB, sourceUrl: signed("a"), overlayUrl: null, uploadUrl: upload, audioStyle: "none" }),
    ).toThrow(/Nothing to render/);
  });
});

describe("helpers", () => {
  it("storagePaths keeps everything in the owner's folder", () => {
    expect(storagePaths(U, G)).toEqual({
      source: `${U}/${G}.mp4`,
      overlay: `${U}/${G}.overlay.png`,
      final: `${U}/${G}.final.mp4`,
    });
    expect(() => storagePaths("../x", G)).toThrow();
  });

  it("needsRender / hasGreeting", () => {
    expect(needsRender("none", false)).toBe(false);
    expect(needsRender("none", true)).toBe(true);
    expect(needsRender("chill", false)).toBe(true);
    expect(hasGreeting("  ")).toBe(false);
    expect(hasGreeting("Hi")).toBe(true);
    expect(hasGreeting(null)).toBe(false);
  });

  it("normalizeAudioStyle matches the worker", () => {
    expect(["cheerful", "chill", "none", "static", ""].map(normalizeAudioStyle)).toEqual(["cheerful", "chill", "none", "none", "none"]);
  });

  it("absoluteStorageUrl leaves absolute URLs alone", () => {
    expect(absoluteStorageUrl(SB, "https://x.y/z")).toBe("https://x.y/z");
  });
});

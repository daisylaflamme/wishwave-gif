import { describe, expect, it } from "vitest";
import { isStorageUrl, secretMatches, validateRenderRequest } from "./validate.mjs";

const SB = "https://abc.supabase.co";
const sign = (p) => `${SB}/storage/v1/object/sign/wishwave-generated/${p}?token=t`;
const upload = `${SB}/storage/v1/object/upload/sign/wishwave-generated/u/g.final.mp4?token=t`;

describe("validateRenderRequest", () => {
  it("accepts a valid request and normalizes style", () => {
    const r = validateRenderRequest({ sourceUrl: sign("u/g.mp4"), overlayUrl: sign("u/g.overlay.png"), uploadUrl: upload, audioStyle: "chill" }, SB);
    expect(r).toEqual({ ok: true, value: expect.objectContaining({ audioStyle: "chill", overlayUrl: sign("u/g.overlay.png") }) });
  });

  it("rejects URLs on other hosts (SSRF)", () => {
    expect(validateRenderRequest({ sourceUrl: "https://evil.example/storage/v1/object/sign/x", uploadUrl: upload, audioStyle: "chill" }, SB))
      .toEqual({ ok: false, error: "bad_source_url" });
    expect(validateRenderRequest({ sourceUrl: sign("a"), overlayUrl: "http://169.254.169.254/", uploadUrl: upload, audioStyle: "chill" }, SB))
      .toEqual({ ok: false, error: "bad_overlay_url" });
    expect(validateRenderRequest({ sourceUrl: sign("a"), uploadUrl: sign("a"), audioStyle: "chill" }, SB))
      .toEqual({ ok: false, error: "bad_upload_url" });
  });

  it("rejects requests with nothing to do", () => {
    expect(validateRenderRequest({ sourceUrl: sign("a"), uploadUrl: upload, audioStyle: "none" }, SB))
      .toEqual({ ok: false, error: "nothing_to_render" });
  });

  it("rejects bad bodies", () => {
    expect(validateRenderRequest(null, SB).ok).toBe(false);
    expect(validateRenderRequest({ sourceUrl: sign("a"), uploadUrl: upload, audioStyle: 5 }, SB).ok).toBe(false);
  });
});

describe("isStorageUrl", () => {
  it("requires https, same origin and prefix", () => {
    expect(isStorageUrl(sign("a"), SB, "/storage/v1/object/sign/")).toBe(true);
    expect(isStorageUrl(sign("a").replace("https", "http"), SB, "/storage/v1/object/sign/")).toBe(false);
    expect(isStorageUrl(`${SB}.evil.com/storage/v1/object/sign/a`, SB, "/storage/v1/object/sign/")).toBe(false);
    expect(isStorageUrl("not a url", SB, "/")).toBe(false);
  });
});

describe("secretMatches", () => {
  it("compares secrets", () => {
    expect(secretMatches("s3cret", "s3cret")).toBe(true);
    expect(secretMatches("s3cre", "s3cret")).toBe(false);
    expect(secretMatches(undefined, "s3cret")).toBe(false);
    expect(secretMatches("", "")).toBe(false);
  });
});

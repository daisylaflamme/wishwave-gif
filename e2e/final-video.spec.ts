import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// All backend traffic is mocked: auth, REST, storage and Edge Functions (incl. render-final).
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// Public browser config (main moved it out of .env into public-cloud-config.json).
const SB: string = JSON.parse(fs.readFileSync(path.join(ROOT, "public-cloud-config.json"), "utf8")).url;
const REF = new URL(SB).hostname.split(".")[0];
const RAW = fs.readFileSync(path.join(ROOT, "e2e/fixtures/raw.mp4"));
const FINAL = fs.readFileSync(path.join(ROOT, "e2e/fixtures/final.mp4"));

const USER_ID = "11111111-2222-3333-4444-555555555555";
const GEN_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const MESSAGE = "Happy birthday Zoë 🎂";
const RAW_URL = `${SB}/storage/v1/object/sign/wishwave-generated/${USER_ID}/${GEN_ID}.mp4?token=raw`;
const FINAL_URL = `${SB}/storage/v1/object/sign/wishwave-generated/${USER_ID}/${GEN_ID}.final.mp4?token=final`;

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 86_400;
const user = {
  id: USER_ID,
  aud: "authenticated",
  role: "authenticated",
  email: "e2e@example.com",
  app_metadata: { provider: "google" },
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const session = {
  access_token: `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: USER_ID, exp, aud: "authenticated", role: "authenticated" })}.sig`,
  refresh_token: "refresh",
  token_type: "bearer",
  expires_in: 86_400,
  expires_at: exp,
  user,
};

type RenderMode = "overlay-missing-then-ready" | "fallback";

interface Calls {
  functions: string[];
  overlayUploads: { contentType: string; body: Buffer }[];
}

async function mockBackend(page: Page, mode: RenderMode, { signedIn = true } = {}): Promise<Calls> {
  const calls: Calls = { functions: [], overlayUploads: [] };
  let renderCalls = 0;

  await page.addInitScript(
    ({ ref, session, genId, signedIn }) => {
      if (signedIn) localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session));
      sessionStorage.setItem("wishwave:session-generation-ids", JSON.stringify([genId]));
    },
    { ref: REF, session, genId: GEN_ID, signedIn },
  );

  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });

  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const p = url.pathname;
    if (req.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    }
    if (p.startsWith("/auth/v1/")) return json(route, p.endsWith("/user") ? user : session);
    if (p.startsWith("/rest/v1/user_credits")) {
      const row = { credits: 5, lifetime_purchased: 5, lifetime_used: 0 };
      return json(route, (req.headers()["accept"] ?? "").includes("vnd.pgrst.object") ? row : [row]);
    }
    if (p.startsWith("/rest/v1/generations")) {
      return json(route, [
        {
          id: GEN_ID,
          user_id: USER_ID,
          status: "ready",
          video_url: RAW_URL,
          recipient_name: MESSAGE,
          motion_style: "wave",
          audio_style: "cheerful",
          audio_url: null,
          image_url: "",
          runway_job_id: "job",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ]);
    }
    if (p.startsWith("/rest/v1/")) return json(route, []);
    if (p.startsWith("/storage/v1/object/sign/")) {
      const body = p.endsWith(".final.mp4") ? FINAL : RAW;
      return route.fulfill({ status: 200, contentType: "video/mp4", body, headers: { "access-control-allow-origin": "*" } });
    }
    if (p.startsWith("/storage/v1/object/wishwave-generated/") && req.method() !== "GET") {
      calls.overlayUploads.push({ contentType: req.headers()["content-type"] ?? "", body: req.postDataBuffer() ?? Buffer.alloc(0) });
      return json(route, { Key: p.replace("/storage/v1/object/", "") });
    }
    if (p.startsWith("/functions/v1/")) {
      const name = p.split("/").pop()!;
      calls.functions.push(name);
      if (name === "render-final") {
        renderCalls++;
        await new Promise((r) => setTimeout(r, 1200)); // long enough to see the progress state
        if (mode === "fallback") {
          return json(route, { status: "fallback", error: "render_failed", message: "We couldn't add the music and greeting this time. You can download the original video, or try again — it won't use a credit." });
        }
        if (renderCalls === 1) {
          return json(route, { status: "fallback", error: "overlay_missing", message: "x" }, 409);
        }
        return json(route, { status: "ready", finalUrl: FINAL_URL, cached: false });
      }
      return json(route, {});
    }
    return json(route, {});
  });

  return calls;
}

async function openHistoryItem(page: Page) {
  await page.goto("/");
  await page.getByText("Recent Greetings").waitFor();
  await page.getByText(MESSAGE).click();
}

test.describe("final MP4 with music and greeting", () => {
  test("renders, previews muted with a working sound toggle, and downloads the final MP4", async ({ page }) => {
    const calls = await mockBackend(page, "overlay-missing-then-ready");
    await openHistoryItem(page);

    // Render step is announced while it runs
    await expect(page.getByRole("status").filter({ hasText: "Adding music and greeting…" })).toBeAttached();

    const video = page.getByTestId("result-video");
    await expect(video).toHaveAttribute("data-final", "true");
    await expect(video).toHaveAttribute("src", FINAL_URL);

    // The greeting PNG was drawn in the browser and uploaded once (overlay_missing → retry)
    expect(calls.overlayUploads).toHaveLength(1);
    // supabase-js sends Blobs as multipart/form-data: the PNG part must be inside.
    const upload = calls.overlayUploads[0];
    expect(upload.body.indexOf(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBeGreaterThan(-1);
    expect(upload.body.toString("latin1")).toContain("image/png");
    expect(calls.functions.filter((f) => f === "render-final")).toHaveLength(2);
    // No credit-consuming function is ever called from the result view
    expect(calls.functions.every((f) => f === "render-final")).toBe(true);

    // Muted by default; labelled toggle
    // The button's visible text is its name and says what it will do.
    const soundOn = page.getByRole("button", { name: "Turn sound on" });
    await expect(soundOn).toBeVisible();
    expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);
    await soundOn.click();
    const soundOff = page.getByRole("button", { name: "Turn sound off" });
    await expect(soundOff).toBeVisible();
    expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(false);
    await soundOff.click();
    expect(await video.evaluate((v: HTMLVideoElement) => v.muted)).toBe(true);

    // Credit line next to the result
    await expect(page.getByRole("link", { name: "Music by Kevin MacLeod (CC BY 4.0)" })).toBeVisible();

    // Download = the final MP4 bytes
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download video with music" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("gifspark-happy-birthday-zoe.mp4");
    const saved = fs.readFileSync((await download.path())!);
    expect(saved.equals(FINAL)).toBe(true);
  });

  test("GIF and WebP still export (silent, from the original video)", async ({ page }) => {
    await mockBackend(page, "overlay-missing-then-ready");
    await openHistoryItem(page);
    await expect(page.getByTestId("result-video")).toHaveAttribute("data-final", "true");

    const [webp] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      page.getByRole("button", { name: "Animated WebP" }).click(),
    ]);
    const webpBytes = fs.readFileSync((await webp.path())!);
    expect(webp.suggestedFilename()).toBe("gifspark-happy-birthday-zoe.webp");
    expect(webpBytes.subarray(0, 4).toString("latin1")).toBe("RIFF");
    expect(webpBytes.subarray(8, 12).toString("latin1")).toBe("WEBP");

    const [gif] = await Promise.all([
      page.waitForEvent("download", { timeout: 60_000 }),
      page.getByRole("button", { name: "GIF", exact: true }).click(),
    ]);
    const gifBytes = fs.readFileSync((await gif.path())!);
    expect(gif.suggestedFilename()).toBe("gifspark-happy-birthday-zoe.gif");
    expect(gifBytes.subarray(0, 6).toString("latin1")).toBe("GIF89a");
  });

  test("if rendering fails, offers the original video with a clear message", async ({ page }) => {
    const calls = await mockBackend(page, "fallback");
    await openHistoryItem(page);

    const alert = page.getByRole("alert").filter({ hasText: "couldn't add the music and greeting" });
    await expect(alert).toBeVisible();
    await expect(alert).toContainText("won't use a credit");
    await expect(page.getByRole("button", { name: "Download video with music" })).toBeDisabled();
    await expect(page.getByTestId("result-video")).toHaveAttribute("data-final", "false");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download original video (no music or greeting)" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("gifspark-happy-birthday-zoe-original.mp4");
    expect(fs.readFileSync((await download.path())!).equals(RAW)).toBe(true);

    // Try again calls render-final again — and nothing else
    await page.getByRole("button", { name: "Try again" }).click();
    await expect.poll(() => calls.functions.filter((f) => f === "render-final").length).toBe(2);
    expect(calls.functions.every((f) => f === "render-final")).toBe(true);
  });
});

test.describe("logo", () => {
  test("goes home from the sign-in page", async ({ page }) => {
    await mockBackend(page, "fallback", { signedIn: false });
    await page.goto("/auth");
    await page.getByRole("link", { name: /^GifSpark/ }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("radiogroup", { name: "Music" })).toBeVisible();
  });

  test("leaves the result screen for the start screen; the greeting stays in history", async ({ page }) => {
    await mockBackend(page, "overlay-missing-then-ready");
    await openHistoryItem(page);
    await expect(page.getByTestId("result-video")).toBeVisible();

    await page.getByRole("link", { name: /^GifSpark/ }).click();
    await expect(page.getByTestId("result-video")).toHaveCount(0);
    await expect(page.getByRole("radiogroup", { name: "Music" })).toBeVisible();
    await expect(page.getByText("Recent Greetings")).toBeVisible();
    await expect(page.getByText(MESSAGE)).toBeVisible();
  });
});

test.describe("music picker and credits", () => {
  test("music radio group works with the keyboard", async ({ page }) => {
    await mockBackend(page, "fallback", { signedIn: false });
    await page.goto("/");
    const group = page.getByRole("radiogroup", { name: "Music" });
    await expect(group.getByRole("radio")).toHaveCount(3);
    const chill = group.getByRole("radio", { name: /Chill/ });
    await expect(chill).toBeChecked(); // the default
    // Arrow keys move focus within the group; Space selects the focused option. (Radix also
    // selects on arrow focus, but only while the key is held, which is timing-sensitive under load.)
    await chill.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(group.getByRole("radio", { name: /Cheerful/ })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(group.getByRole("radio", { name: /Cheerful/ })).toBeChecked();
    await page.keyboard.press("ArrowLeft"); // wraps around
    await expect(group.getByRole("radio", { name: /No music/ })).toBeFocused();
    await page.keyboard.press("Space");
    await expect(group.getByRole("radio", { name: /No music/ })).toBeChecked();

    // Main's compact frame picker sits next to it and is an independent radio group.
    const frames = page.getByRole("radiogroup", { name: "Choose a frame vibe (optional)" });
    const firstFrame = frames.getByRole("radio").first();
    await expect(firstFrame).toBeChecked();
    await firstFrame.focus();
    await page.keyboard.press("ArrowRight");
    await expect(frames.getByRole("radio").nth(1)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(frames.getByRole("radio").nth(1)).toBeChecked();
    await expect(group.getByRole("radio", { name: /No music/ })).toBeChecked(); // music choice untouched
  });

  test("music previews play before choosing, one at a time, without changing the choice", async ({ page }) => {
    await mockBackend(page, "fallback", { signedIn: false });
    await page.goto("/");
    const group = page.getByRole("radiogroup", { name: "Music" });
    const audio = page.getByTestId("music-preview-audio");
    const isPlaying = () => audio.evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime > 0);
    await expect(group.getByRole("radio", { name: /Chill/ })).toBeChecked();
    await expect(page.getByRole("button", { name: /No music/ })).toHaveCount(0);

    await page.getByRole("button", { name: "Listen to Cheerful" }).click();
    await expect.poll(isPlaying).toBe(true);
    expect(await audio.evaluate((a: HTMLAudioElement) => a.src)).toMatch(/\/audio\/preview-cheerful\.mp3$/);
    await expect(page.getByRole("button", { name: "Stop Cheerful" })).toHaveAttribute("data-playing", "true");
    await expect(page.getByRole("status").filter({ hasText: "Playing Cheerful preview" })).toBeAttached();

    // Switching to Chill replaces Cheerful; the selected track does not change (listen-only).
    await page.getByRole("button", { name: "Listen to Chill" }).click();
    await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.src)).toMatch(/preview-chill\.mp3$/);
    await expect.poll(isPlaying).toBe(true);
    await expect(page.getByRole("button", { name: "Listen to Cheerful" })).toHaveAttribute("data-playing", "false");
    await expect(group.getByRole("radio", { name: /Chill/ })).toBeChecked();

    // Stop
    await page.getByRole("button", { name: "Stop Chill" }).click();
    expect(await audio.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
    await expect(page.getByRole("button", { name: "Listen to Chill" })).toBeVisible();

    // The clip file itself is served (5 s MP3 bundled in public/audio)
    const res = await page.request.get("/audio/preview-chill.mp3");
    expect(res.ok()).toBe(true);
    expect(res.headers()["content-type"]).toMatch(/audio\/mpeg/);
  });

  for (const [from, linkName] of [
    ["music picker", "Music by Kevin MacLeod (CC BY 4.0)"],
    ["footer", "Music credits"],
  ] as const) {
    test(`Music credits section is reachable from the ${from}`, async ({ page }) => {
      await mockBackend(page, "fallback", { signedIn: false });
      await page.goto("/");
      const link = from === "footer" ? page.locator("footer").getByRole("link", { name: linkName }) : page.getByRole("link", { name: linkName });
      await link.click();

      await expect(page).toHaveURL(/\/legal#music-credits$/);
      const section = page.locator("#music-credits");
      await expect(section.getByRole("heading", { name: "Music credits" })).toBeInViewport();
      await expect(section).toContainText('"Pinball Spring" Kevin MacLeod (incompetech.com)');
      await expect(section).toContainText('"Carefree" Kevin MacLeod (incompetech.com)');
      await expect(section).toContainText("Licensed under Creative Commons: By Attribution 4.0 License");

      const licenseLinks = section.getByRole("link", { name: "http://creativecommons.org/licenses/by/4.0/ (opens in a new tab)" });
      await expect(licenseLinks).toHaveCount(2);
      for (const l of await licenseLinks.all()) {
        await expect(l).toHaveAttribute("href", "http://creativecommons.org/licenses/by/4.0/");
        await expect(l).toHaveAttribute("target", "_blank");
        await expect(l).toHaveAttribute("rel", /noopener/);
      }
      // Table of contents link
      await expect(page.getByRole("navigation").getByRole("link", { name: "Music credits" })).toHaveAttribute("href", "#music-credits");
    });
  }
});

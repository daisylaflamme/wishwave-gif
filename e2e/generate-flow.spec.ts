import { expect, test, type Page, type Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Full create flow with every backend mocked: Supabase auth/REST/storage, the
// Edge Functions (runway-generate, runway-poll, render-final → render worker)
// and Stripe. Runs in the desktop and mobile-390 projects.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SB: string = JSON.parse(fs.readFileSync(path.join(ROOT, "public-cloud-config.json"), "utf8")).url;
const REF = new URL(SB).hostname.split(".")[0];
const fixture = (f: string) => fs.readFileSync(path.join(ROOT, "e2e/fixtures", f));
const RAW = fixture("raw.mp4");
const FINAL = fixture("final.mp4");
const PORTRAIT = path.join(ROOT, "e2e/fixtures/portrait.png");

const USER_ID = "11111111-2222-3333-4444-555555555555";
const GEN_ID = "bbbbbbbb-cccc-dddd-eeee-ffffffffffff";
const MESSAGE = "Happy birthday Zoë 🎂";

const b64url = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 86_400;
const user = { id: USER_ID, aud: "authenticated", role: "authenticated", email: "e2e@example.com", app_metadata: { provider: "google" }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z" };
const session = {
  access_token: `${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: USER_ID, exp, aud: "authenticated", role: "authenticated" })}.sig`,
  refresh_token: "refresh",
  token_type: "bearer",
  expires_in: 86_400,
  expires_at: exp,
  user,
};

interface Recorded {
  inserts: Record<string, unknown>[];
  functions: { name: string; body: Record<string, unknown> }[];
  uploads: string[];
  stripe: string[];
}

async function mockEverything(page: Page, { credits }: { credits: number }): Promise<Recorded> {
  const rec: Recorded = { inserts: [], functions: [], uploads: [], stripe: [] };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });

  await page.addInitScript(({ ref, session }) => localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session)), { ref: REF, session });

  // Stripe must never be reached for real.
  await page.route(/https:\/\/([a-z0-9-]+\.)*stripe\.(com|network)\//, (route) => {
    rec.stripe.push(route.request().url());
    return route.abort();
  });

  await page.route(`${SB}/**`, async (route) => {
    const req = route.request();
    const p = new URL(req.url()).pathname;
    const method = req.method();
    if (method === "OPTIONS") {
      return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" } });
    }
    if (p.startsWith("/auth/v1/")) return json(route, p.endsWith("/user") ? user : session);
    if (p.startsWith("/rest/v1/user_credits")) {
      const row = { credits, lifetime_purchased: credits, lifetime_used: 0 };
      return json(route, (req.headers()["accept"] ?? "").includes("vnd.pgrst.object") ? row : [row]);
    }
    if (p.startsWith("/rest/v1/generations")) {
      if (method === "POST") {
        const body = req.postDataJSON();
        rec.inserts.push(Array.isArray(body) ? body[0] : body);
        return json(route, { id: GEN_ID, ...rec.inserts.at(-1), created_at: new Date().toISOString() }, 201);
      }
      return json(route, []);
    }
    if (p.startsWith("/rest/v1/")) return json(route, []);

    // Storage: sign (POST → JSON), read signed object (GET → bytes), upload (POST/PUT)
    if (p.startsWith("/storage/v1/object/sign/")) {
      if (method === "POST") return json(route, { signedURL: `${p.replace("/storage/v1", "")}?token=t` });
      return route.fulfill({ status: 200, contentType: "video/mp4", body: p.includes(".final.mp4") ? FINAL : RAW, headers: { "access-control-allow-origin": "*" } });
    }
    if (p.startsWith("/storage/v1/object/") && method !== "GET") {
      rec.uploads.push(p.replace("/storage/v1/object/", ""));
      return json(route, { Key: p.replace("/storage/v1/object/", "") });
    }

    if (p.startsWith("/functions/v1/")) {
      const name = p.split("/").pop()!;
      rec.functions.push({ name, body: req.postDataJSON() ?? {} });
      switch (name) {
        case "runway-generate":
          return json(route, { jobId: "job-1" });
        case "runway-poll":
          return json(route, { status: "SUCCEEDED", videoUrl: `${SB}/storage/v1/object/sign/wishwave-generated/${USER_ID}/${GEN_ID}.mp4?token=raw` });
        case "render-final":
          await new Promise((r) => setTimeout(r, 1200)); // long enough to see the step
          return json(route, { status: "ready", finalUrl: `${SB}/storage/v1/object/sign/wishwave-generated/${USER_ID}/${GEN_ID}.final.mp4?token=final`, cached: false });
        case "create-checkout":
          return json(route, { clientSecret: "cs_test_mock" });
        default:
          return json(route, {});
      }
    }
    return json(route, {});
  });
  return rec;
}

test.describe("create flow", () => {
  test("upload → style + music → generate → download the final MP4", async ({ page }) => {
    test.setTimeout(120_000);
    const rec = await mockEverything(page, { credits: 5 });
    await page.goto("/");
    await expect(page.getByText("5 animations remaining")).toBeVisible();

    // Upload + crop
    await page.locator('input[type="file"]').setInputFiles(PORTRAIT);
    await expect(page.getByRole("dialog", { name: "Reposition photo" })).toBeVisible();
    await page.getByRole("button", { name: "Use this framing" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Customize
    await page.getByPlaceholder(/Add a message/).fill(MESSAGE);
    await page.getByRole("radiogroup", { name: "Motion Style" }).getByRole("radio", { name: /Thumbs Up/ }).click();
    await page.getByRole("radiogroup", { name: "Music" }).getByRole("radio", { name: /Chill/ }).click();
    await page.getByRole("checkbox", { name: /I confirm I have permission/ }).click();

    // Generate (the first poll waits 5 s, as in production)
    await page.getByRole("button", { name: "Animate Photo" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Adding music and greeting…" })).toBeAttached({ timeout: 20_000 });

    const video = page.getByTestId("result-video");
    await expect(video).toHaveAttribute("data-final", "true", { timeout: 20_000 });

    // What was sent to the backend
    expect(rec.inserts[0]).toMatchObject({ user_id: USER_ID, motion_style: "thumbs_up", audio_style: "chill", recipient_name: MESSAGE, status: "generating_video" });
    expect(rec.functions.map((f) => f.name)).toEqual(["runway-generate", "runway-poll", "render-final"]);
    expect(rec.functions[0].body).toMatchObject({ motionStyle: "thumbs_up", frameStyle: "none", generationId: GEN_ID });
    expect(rec.functions[2].body).toEqual({ generationId: GEN_ID });
    expect(rec.uploads.some((u) => u.startsWith(`wishwave-uploads/${USER_ID}/`))).toBe(true);
    expect(rec.uploads).toContain(`wishwave-generated/${USER_ID}/${GEN_ID}.overlay.png`);

    // Download = the final MP4
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download video with music" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("gifspark-happy-birthday-zoe.mp4");
    expect(fs.readFileSync((await download.path())!).equals(FINAL)).toBe(true);
    expect(rec.stripe).toEqual([]);
  });

  test("with 0 credits: Animate is blocked and the pricing dialog opens without contacting Stripe", async ({ page }) => {
    const rec = await mockEverything(page, { credits: 0 });
    await page.goto("/");
    await expect(page.getByText("You're out of animation credits.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Animate Photo" })).toBeDisabled();

    await page.getByRole("button", { name: "Buy credits" }).click();
    const dialog = page.getByRole("dialog", { name: "Buy Credits" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText("0 credits")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    expect(rec.functions.map((f) => f.name)).not.toContain("runway-generate");
    // Opening the dialog only loads the Stripe.js library (blocked here); no checkout
    // session is created and no Stripe API is called until a pack is chosen.
    expect(rec.functions.map((f) => f.name)).not.toContain("create-checkout");
    expect(rec.stripe.every((u) => /^https:\/\/js\.stripe\.com\/[^/]+\/stripe\.js$/.test(u))).toBe(true);
  });
});

/** Shared Playwright backend mock: Supabase auth/REST/storage, Edge Functions and Stripe. */
import type { Page, Route } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const SB: string = JSON.parse(fs.readFileSync(path.join(ROOT, "public-cloud-config.json"), "utf8")).url;
export const REF = new URL(SB).hostname.split(".")[0];
export const fixture = (f: string) => fs.readFileSync(path.join(ROOT, "e2e/fixtures", f));
export const RAW = fixture("raw.mp4");
export const FINAL = fixture("final.mp4");
export const PORTRAIT = path.join(ROOT, "e2e/fixtures/portrait.png");

export const USER_ID = "11111111-2222-3333-4444-555555555555";
export const GEN_ID = "bbbbbbbb-cccc-dddd-eeee-ffffffffffff";
export const MESSAGE = "Happy birthday Zoë 🎂";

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

/** A finished generation, listed under Recent Greetings when `history` is on. */
export const HISTORY_ROW = {
  id: GEN_ID,
  user_id: USER_ID,
  status: "ready",
  video_url: `${SB}/storage/v1/object/sign/wishwave-generated/${USER_ID}/${GEN_ID}.mp4?token=raw`,
  recipient_name: MESSAGE,
  motion_style: "wave",
  audio_style: "cheerful",
  audio_url: `${USER_ID}/${GEN_ID}.final.mp4`,
  image_url: "",
  runway_job_id: "job",
  created_at: "2026-12-01T10:00:00Z",
  updated_at: "2026-12-01T10:00:00Z",
};

export interface Recorded {
  inserts: Record<string, unknown>[];
  functions: { name: string; body: Record<string, unknown> }[];
  uploads: string[];
  stripe: string[];
}

export async function mockEverything(
  page: Page,
  {
    credits,
    signedIn = true,
    purchases = [],
    history = false,
    native = false,
  }: { credits: number; signedIn?: boolean; purchases?: Record<string, unknown>[]; history?: boolean; native?: boolean },
): Promise<Recorded> {
  const rec: Recorded = { inserts: [], functions: [], uploads: [], stripe: [] };
  const json = (route: Route, body: unknown, status = 200) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body), headers: { "access-control-allow-origin": "*" } });

  if (native) {
    // Like the native runtime: window.Capacitor exists before the app runs, and the Android
    // bridge makes @capacitor/core report "android" too. No real native calls are made.
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.androidBridge = { postMessage: () => {} };
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
    });
  }
  if (history) {
    await page.addInitScript((id) => sessionStorage.setItem("wishwave:session-generation-ids", JSON.stringify([id])), GEN_ID);
  }
  if (signedIn) {
    await page.addInitScript(({ ref, session }) => localStorage.setItem(`sb-${ref}-auth-token`, JSON.stringify(session)), { ref: REF, session });
  }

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
      return json(route, history ? [HISTORY_ROW] : []);
    }
    if (p.startsWith("/rest/v1/purchases")) {
      const wanted = new URL(req.url()).searchParams.get("stripe_session_id"); // "eq.<id>"
      return json(route, wanted ? purchases.filter((x) => `eq.${x.stripe_session_id}` === wanted) : purchases);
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

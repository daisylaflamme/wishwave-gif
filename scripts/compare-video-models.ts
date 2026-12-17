// Side-by-side test of Runway video models on the same photos and prompts.
// Nothing touches the app, Supabase or users' credits; it only spends Runway credits.
//
// Usage (from the repo root):
//   RUNWAY_API_KEY=key_... bun scripts/compare-video-models.ts photo1.jpg photo2.png
//   RUNWAY_API_KEY=key_... bun scripts/compare-video-models.ts --motions=wave,dance --frame=none https://.../photo.jpg
//
// Photos can be local files or public https URLs. Results go to compare-output/
// with an index.html you open in a browser to watch the clips side by side.
//
// Cost: each photo × motion runs every variant below. With the defaults that is
// 25 (gen4_turbo 720p) + 16 (Grok auto_720p) + 11 (Grok auto_480p) = 52 Runway
// credits ($0.52) per photo per motion.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { buildPrompt, MOTION_CONFIG } from "../supabase/functions/runway-generate/prompt.ts";
import { buildRunwayBody, resolveModel, type ResolvedModel } from "../supabase/functions/runway-generate/model.ts";

const API = "https://api.dev.runwayml.com/v1";
const OUT_DIR = "compare-output";
const POLL_MS = 5000;
const TIMEOUT_MS = 6 * 60 * 1000;

const VARIANTS: { label: string; video: ResolvedModel }[] = [
  { label: "gen4_turbo 720p", video: resolveModel("gen4_turbo", "1280:720") },
  { label: "grok_imagine_1_5_lite 720p", video: resolveModel("grok_imagine_1_5_lite", "auto_720p") },
  { label: "grok_imagine_1_5_lite 480p (default)", video: resolveModel("grok_imagine_1_5_lite", "auto_480p") },
];

const MIME: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };

function parseArgs(argv: string[]) {
  let motions = ["wave", "dance", "smile"];
  let frame = "none";
  const photos: string[] = [];
  for (const arg of argv) {
    if (arg.startsWith("--motions=")) motions = arg.slice(10).split(",").map((m) => m.trim()).filter(Boolean);
    else if (arg.startsWith("--frame=")) frame = arg.slice(8);
    else photos.push(arg);
  }
  const unknown = motions.filter((m) => !MOTION_CONFIG[m]);
  if (unknown.length) throw new Error(`Unknown motion(s): ${unknown.join(", ")}. Options: ${Object.keys(MOTION_CONFIG).join(", ")}`);
  if (!photos.length) throw new Error("Give at least one photo (a file path or https URL).");
  return { motions, frame, photos };
}

/** Runway accepts https URLs or data URIs for promptImage. */
async function toPromptImage(photo: string): Promise<string> {
  if (/^https:\/\//i.test(photo)) return photo;
  const mime = MIME[extname(photo).toLowerCase()];
  if (!mime) throw new Error(`${photo}: use a .jpg, .png or .webp file`);
  const bytes = await readFile(photo);
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

function headers(key: string) {
  return { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Runway-Version": "2024-11-06" };
}

async function generate(key: string, video: ResolvedModel, image: string, prompt: string): Promise<string> {
  const start = await fetch(`${API}/image_to_video`, {
    method: "POST",
    headers: headers(key),
    body: JSON.stringify(buildRunwayBody(video, image, prompt)),
  });
  if (!start.ok) throw new Error(`start failed ${start.status}: ${await start.text()}`);
  const { id } = await start.json();

  const deadline = Date.now() + TIMEOUT_MS;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_MS));
    const poll = await fetch(`${API}/tasks/${encodeURIComponent(id)}`, { headers: headers(key) });
    if (!poll.ok) throw new Error(`poll failed ${poll.status}`);
    const task = await poll.json();
    if (task.status === "SUCCEEDED" && task.output?.[0]) return task.output[0];
    if (task.status === "FAILED" || task.status === "CANCELLED") {
      throw new Error(`task ${task.status}: ${task.failure ?? task.failureCode ?? "no reason given"}`);
    }
  }
  throw new Error("timed out after 6 minutes");
}

type Result = { photo: string; motion: string; label: string; credits: number; file?: string; error?: string; seconds?: number };

async function main() {
  const key = process.env.RUNWAY_API_KEY;
  if (!key) throw new Error("Set RUNWAY_API_KEY first.");
  const { motions, frame, photos } = parseArgs(process.argv.slice(2));

  const perRun = VARIANTS.reduce((sum, v) => sum + v.video.estimatedCredits, 0);
  const total = perRun * photos.length * motions.length;
  console.log(`${photos.length} photo(s) × ${motions.length} motion(s) × ${VARIANTS.length} models ≈ ${total} Runway credits ($${(total / 100).toFixed(2)})`);

  await mkdir(OUT_DIR, { recursive: true });
  const results: Result[] = [];

  for (const [p, photo] of photos.entries()) {
    const image = await toPromptImage(photo);
    const photoName = `${p + 1}-${basename(photo).replace(/[^\w.-]+/g, "_").replace(/\.\w+$/, "")}`;
    for (const motion of motions) {
      const prompt = buildPrompt(motion, frame);
      // Run the models for one photo+motion at the same time so they finish together.
      const batch = await Promise.all(
        VARIANTS.map(async ({ label, video }): Promise<Result> => {
          const began = Date.now();
          const base = { photo: photoName, motion, label, credits: video.estimatedCredits };
          try {
            const url = await generate(key, video, image, prompt);
            const file = `${photoName}__${motion}__${video.model}_${video.ratio.replace(":", "x")}.mp4`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`download failed ${res.status}`);
            await writeFile(join(OUT_DIR, file), Buffer.from(await res.arrayBuffer()));
            return { ...base, file, seconds: Math.round((Date.now() - began) / 1000) };
          } catch (e) {
            return { ...base, error: e instanceof Error ? e.message : String(e) };
          }
        }),
      );
      for (const r of batch) console.log(`${r.photo} / ${r.motion} / ${r.label}: ${r.error ? `FAILED – ${r.error}` : `${r.file} (${r.seconds}s)`}`);
      results.push(...batch);
      await writeFile(join(OUT_DIR, "index.html"), renderPage(results));
    }
  }
  console.log(`\nDone. Open ${OUT_DIR}/index.html to compare.`);
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function renderPage(results: Result[]): string {
  const groups = new Map<string, Result[]>();
  for (const r of results) {
    const k = `${r.photo} — ${r.motion}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const rows = [...groups].map(([title, items]) => `
    <section><h2>${esc(title)}</h2><div class="row">${items.map((r) => `
      <figure>
        ${r.file ? `<video src="${esc(r.file)}" controls loop muted autoplay playsinline></video>` : `<div class="err">${esc(r.error ?? "")}</div>`}
        <figcaption><b>${esc(r.label)}</b><br>${r.credits} credits · $${(r.credits / 100).toFixed(2)}${r.seconds ? ` · ${r.seconds}s wait` : ""}</figcaption>
      </figure>`).join("")}</div></section>`).join("");
  return `<!doctype html><meta charset="utf-8"><title>GifSpark model comparison</title>
<style>
  body{font:15px system-ui,sans-serif;margin:24px;background:#faf8f5;color:#222}
  h1{font-size:22px} h2{font-size:16px;margin:28px 0 10px}
  .row{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:16px}
  figure{margin:0;background:#fff;border-radius:10px;padding:10px;box-shadow:0 1px 3px #0002}
  video{width:100%;border-radius:6px;background:#000}
  .err{color:#b00020;padding:40px 10px;text-align:center}
  figcaption{margin-top:8px;font-size:13px;line-height:1.5}
</style>
<h1>GifSpark model comparison</h1>
<p>Same photo and prompt across models. Check face likeness, hands, whether the motion is clear, and odd extra people or objects.</p>
${rows}`;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

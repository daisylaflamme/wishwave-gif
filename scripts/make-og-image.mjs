#!/usr/bin/env node
// Renders the social share image (Open Graph / Twitter card), 1200×630, to public/og-image.webp.
// Uses the example portrait already shown in the app ("What's an animated photo?").
// Chrome renders a PNG (~600 KB with the photo); ffmpeg turns it into a ~65 KB WebP (limit: 300 KB).
// Usage: node scripts/make-og-image.mjs   (needs Google Chrome and ffmpeg, or FFMPEG_PATH)
import { chromium } from "@playwright/test";
import { execFileSync } from "node:child_process";
import os from "node:os";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const photo = fs.readFileSync(path.join(root, "src/assets/example-before.png")).toString("base64");
const out = path.join(root, "public/og-image.webp");
const png = path.join(os.tmpdir(), "gifspark-og-image.png");

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 1200px; height: 630px; font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
         background: linear-gradient(135deg, #fdf6f9 0%, #fbe7f0 55%, #fde9d9 100%); display: flex; overflow: hidden; }
  .photo { width: 540px; height: 630px; position: relative; }
  .photo img { width: 100%; height: 100%; object-fit: cover; object-position: 38% 30%; }
  .photo::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg, rgba(0,0,0,0) 70%, #fdf6f9 100%); }
  .badge { position: absolute; left: 28px; bottom: 28px; z-index: 1; background: rgba(255,255,255,.92); color: #2a1f33;
           font-size: 22px; font-weight: 600; padding: 10px 18px; border-radius: 999px; }
  .text { flex: 1; padding: 0 64px 0 40px; display: flex; flex-direction: column; justify-content: center; gap: 26px; }
  .logo { font-size: 84px; font-weight: 800; letter-spacing: -1px; line-height: 1;
          background: linear-gradient(90deg, #b8236e, #e8873d); -webkit-background-clip: text; color: transparent; }
  .logo span { -webkit-text-fill-color: #e8873d; font-size: 64px; }
  h1 { font-size: 46px; line-height: 1.15; color: #2a1f33; font-weight: 700; }
  p { font-size: 26px; line-height: 1.4; color: #4a3f55; }
  .url { font-size: 26px; font-weight: 700; color: #b8236e; }
</style></head><body>
  <div class="photo"><img src="data:image/png;base64,${photo}" alt=""><div class="badge">✨ Animated with AI</div></div>
  <div class="text">
    <div class="logo">GifSpark <span>✦</span></div>
    <h1>Turn one photo into an animated greeting</h1>
    <p>Wave, smile or dance — add a message<br>and music. Download as MP4, WebP or GIF.</p>
    <div class="url">gifspark.app</div>
  </div>
</body></html>`;

const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html, { waitUntil: "load" });
  await page.screenshot({ path: png, type: "png" });
} finally {
  await browser.close();
}
execFileSync(process.env.FFMPEG_PATH || "ffmpeg", [
  "-v", "error", "-y", "-i", png,
  "-c:v", "libwebp", "-quality", "88", "-compression_level", "6", "-preset", "picture", out,
]);
fs.rmSync(png);
const bytes = fs.statSync(out).size;
if (bytes > 300 * 1024) throw new Error(`og-image is ${bytes} bytes (limit 300 KB)`);
console.log(`wrote ${path.relative(root, out)} (${bytes} bytes)`);

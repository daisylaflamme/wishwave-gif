#!/usr/bin/env node
// Checks the SEO files in dist/ after `vite build` (run in CI). Exits 1 on any problem.
// Usage: node scripts/check-seo-build.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const site = (process.env.VITE_SITE_URL || JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8")).siteUrl).replace(/\/+$/, "");
const problems = [];
const check = (ok, msg) => ok || problems.push(msg);
const read = (f) => {
  const p = path.join(dist, f);
  if (!fs.existsSync(p)) { problems.push(`missing dist/${f}`); return ""; }
  return fs.readFileSync(p, "utf8");
};

// sitemap.xml: absolute URLs on the site, the indexable pages only
const sitemap = read("sitemap.xml");
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
check(locs.length > 0, "sitemap.xml has no <loc>");
check(locs.every((u) => u.startsWith(`${site}/`)), `sitemap.xml has URLs outside ${site}: ${locs.join(", ")}`);
for (const p of ["/", "/legal"]) check(locs.includes(`${site}${p}`), `sitemap.xml is missing ${site}${p}`);
check(!/auth|payment/.test(sitemap), "sitemap.xml lists a noindex page");

// robots.txt: crawlable, absolute sitemap
const robots = read("robots.txt");
check(robots.includes(`Sitemap: ${site}/sitemap.xml`), "robots.txt has no absolute Sitemap line");
check(!/Disallow:\s*\/\S/.test(robots), "robots.txt blocks a path (noindex pages must stay crawlable)");

// llms.txt: absolute links on the site
const llms = read("llms.txt");
const links = [...llms.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
check(links.length > 0 && links.every((u) => u.startsWith(`${site}/`)), "llms.txt has relative or foreign links");

// Static pages: own head + readable content, no leftovers
for (const [file, title, canonical] of [
  ["index.html", "GifSpark — Animate your photos in seconds", `${site}/`],
  ["legal/index.html", "Trust &amp; Safety — GifSpark", `${site}/legal`],
]) {
  const html = read(file);
  if (!html) continue;
  check(html.includes(`<title>${title}</title>`), `${file}: wrong <title>`);
  check(html.includes(`<link rel="canonical" href="${canonical}"`), `${file}: wrong canonical`);
  check(html.includes(`property="og:url" content="${canonical}"`), `${file}: wrong og:url`);
  check(html.includes(`content="${site}/og-image.webp"`), `${file}: og:image is not ${site}/og-image.webp`);
  check(/<div id="root"><main class="seo-fallback"><h1>/.test(html), `${file}: no static content in #root`);
  check(!/%(SEO_[A-Z]+|SITE_URL)%|placeholder\.invalid/.test(html), `${file}: unfilled placeholder`);
  check(!/lovable\.app|r2\.dev/.test(html), `${file}: still references lovable.app or r2.dev`);
}

// og-image.webp: exists, ≤ 300 KB, 1200×630 (read from the WebP header)
const og = path.join(dist, "og-image.webp");
if (!fs.existsSync(og)) problems.push("missing dist/og-image.webp");
else {
  const b = fs.readFileSync(og);
  check(b.length <= 300 * 1024, `og-image.webp is ${b.length} bytes (limit 300 KB)`);
  const fourcc = b.toString("latin1", 12, 16);
  let w = 0, h = 0;
  if (fourcc === "VP8X") { w = 1 + b.readUIntLE(24, 3); h = 1 + b.readUIntLE(27, 3); }
  else if (fourcc === "VP8 ") { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; }
  else if (fourcc === "VP8L") { const v = b.readUInt32LE(21); w = 1 + (v & 0x3fff); h = 1 + ((v >> 14) & 0x3fff); }
  check(w === 1200 && h === 630, `og-image.webp is ${w}×${h}, expected 1200×630`);
}

if (problems.length) {
  console.error(`SEO build check failed:\n - ${problems.join("\n - ")}`);
  process.exit(1);
}
console.log(`SEO build check passed (${site}: ${locs.length} sitemap URLs, static /legal, og-image OK)`);

#!/usr/bin/env node
// Regenerates the app's music preview clips (public/audio/preview-<style>.mp3) from
// tracks.json, using the same trim/level/fades as the final MP4. Rerun after changing
// tracks.json. Needs ffmpeg (or FFMPEG_PATH).
// Usage: node render-worker/scripts/make-previews.mjs

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { buildPreviewArgs } from "../lib/ffmpegArgs.mjs";
import { MUSIC_CONFIG, WORKER_DIR, run } from "../lib/render.mjs";

const outDir = join(WORKER_DIR, "..", "public", "audio");
mkdirSync(outDir, { recursive: true });
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";

for (const style of Object.keys(MUSIC_CONFIG.tracks)) {
  const output = join(outDir, `preview-${style}.mp3`);
  await run(ffmpeg, buildPreviewArgs({ audioStyle: style, config: MUSIC_CONFIG, audioDir: WORKER_DIR, output }), 30_000);
  console.log(`wrote ${output}`);
}

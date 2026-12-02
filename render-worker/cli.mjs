#!/usr/bin/env node
// Local render with the exact same ffmpeg arguments as the server.
// Usage: node render-worker/cli.mjs --input in.mp4 --output out.mp4 [--overlay greeting.png] [--style cheerful|chill|none]

import { parseArgs } from "node:util";
import { renderFinal } from "./lib/render.mjs";

const { values } = parseArgs({
  options: {
    input: { type: "string" },
    output: { type: "string" },
    overlay: { type: "string" },
    style: { type: "string", default: "cheerful" },
  },
});

if (!values.input || !values.output) {
  console.error("Usage: node render-worker/cli.mjs --input in.mp4 --output out.mp4 [--overlay greeting.png] [--style cheerful|chill|none]");
  process.exit(2);
}

const { durationSec } = await renderFinal({
  input: values.input,
  output: values.output,
  overlay: values.overlay ?? null,
  audioStyle: values.style,
  ffmpeg: process.env.FFMPEG_PATH || "ffmpeg",
  ffprobe: process.env.FFPROBE_PATH || "ffprobe",
});
console.log(`Rendered ${values.output} (${durationSec.toFixed(2)} s, style=${values.style}, overlay=${!!values.overlay})`);

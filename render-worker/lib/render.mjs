// Runs ffprobe/ffmpeg on local files. Used by both the HTTP server and the CLI.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildFfmpegArgs } from "./ffmpegArgs.mjs";
import { LIMITS } from "./validate.mjs";

export const WORKER_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
export const MUSIC_CONFIG = JSON.parse(readFileSync(join(WORKER_DIR, "tracks.json"), "utf8"));

/** Spawn without a shell; kill after timeoutMs. */
export function run(cmd, args, timeoutMs) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { shell: false, windowsHide: true });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(Object.assign(new Error(`${cmd} timed out`), { code: "timeout" }));
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += d).length > 65536 && (stdout = stdout.slice(-65536)));
    child.stderr.on("data", (d) => (stderr += d).length > 65536 && (stderr = stderr.slice(-65536)));
    child.on("error", (e) => {
      clearTimeout(timer);
      reject(Object.assign(e, { code: "spawn_failed" }));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(Object.assign(new Error(`${cmd} exited with ${code}: ${stderr.slice(-500)}`), { code: "ffmpeg_failed" }));
    });
  });
}

export async function probeDuration(ffprobe, file) {
  try {
    const { stdout } = await run(
      ffprobe,
      ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
      10_000,
    );
    const d = parseFloat(stdout.trim());
    return Number.isFinite(d) && d > 0 ? d : MUSIC_CONFIG.durationSec;
  } catch {
    return MUSIC_CONFIG.durationSec;
  }
}

/**
 * Render the final MP4 from local files.
 * @param {{ input: string, output: string, overlay?: string | null, audioStyle: string,
 *           ffmpeg?: string, ffprobe?: string }} opts
 */
export async function renderFinal({ input, output, overlay = null, audioStyle, ffmpeg = "ffmpeg", ffprobe = "ffprobe" }) {
  const durationSec = await probeDuration(ffprobe, input);
  const args = buildFfmpegArgs({
    input,
    output,
    overlay,
    audioStyle,
    durationSec,
    config: MUSIC_CONFIG,
    audioDir: WORKER_DIR,
  });
  await run(ffmpeg, args, LIMITS.ffmpegTimeoutMs);
  return { durationSec };
}

// Builds the ffmpeg argument list for the final MP4.
//
// Safety: the result is passed to spawn() as an array (no shell), and the
// filter graph is built only from numbers and constants in tracks.json. The
// greeting arrives as a pre-rendered PNG, so no user text ever reaches ffmpeg.

import { creditLines, creditText, trackFor } from "./music.mjs";

const num = (n) => {
  if (typeof n !== "number" || !Number.isFinite(n)) throw new Error("Invalid number in ffmpeg args");
  return Number(n.toFixed(3)).toString();
};

/**
 * @param {object} opts
 * @param {string} opts.input        path to the raw Runway MP4
 * @param {string} opts.output       path for the final MP4
 * @param {string | null} [opts.overlay] path to the greeting PNG (transparent), or null
 * @param {string} opts.audioStyle   "cheerful" | "chill" | "none" (anything else = none)
 * @param {number} opts.durationSec  probed video duration
 * @param {any} opts.config          parsed tracks.json
 * @param {string} opts.audioDir     directory that holds tracks.json's "file" paths
 * @returns {string[]}
 */
export function buildFfmpegArgs({ input, output, overlay = null, audioStyle, durationSec, config, audioDir }) {
  const track = trackFor(config, audioStyle);
  const dur = Math.min(Math.max(durationSec || config.durationSec, 1), 15);

  const args = ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", input];
  let nextInput = 1;

  const overlayIdx = overlay ? nextInput++ : -1;
  if (overlay) args.push("-i", overlay);

  const audioIdx = track ? nextInput++ : -1;
  if (track) {
    // Seek before -i (fast, accurate for MP3) and read a little more than needed.
    args.push("-ss", num(track.startSec), "-t", num(dur + 0.5), "-i", `${audioDir}/${track.file}`);
  }

  const filters = [];
  if (overlay) {
    filters.push(
      `[${overlayIdx}:v][0:v]scale2ref=w=iw:h=ih[ov][base]`,
      `[base][ov]overlay=0:0:format=auto,format=yuv420p[v]`,
    );
  }
  if (track) {
    const fadeOutStart = Math.max(0, dur - config.fadeOutSec);
    filters.push(
      `[${audioIdx}:a]atrim=0:${num(dur)},asetpts=PTS-STARTPTS,` +
        `volume=${num(track.gainDb)}dB,` +
        `afade=t=in:st=0:d=${num(config.fadeInSec)},` +
        `afade=t=out:st=${num(fadeOutStart)}:d=${num(config.fadeOutSec)},` +
        `alimiter=limit=0.891[a]`,
    );
  }
  if (filters.length) args.push("-filter_complex", filters.join(";"));

  // Video: re-encode only when we burn in the greeting; otherwise copy it untouched.
  if (overlay) {
    args.push("-map", "[v]", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p");
  } else {
    args.push("-map", "0:v:0", "-c:v", "copy");
  }

  if (track) {
    args.push("-map", "[a]", "-c:a", "aac", "-b:a", "128k");
  } else {
    args.push("-an");
  }

  // Metadata: drop Runway's tags, then write ours. Credits only when music is used.
  args.push("-map_metadata", "-1", "-metadata", "title=GifSpark greeting");
  if (track) {
    args.push(
      "-metadata", `comment=${creditText(config, audioStyle)}`,
      // MP4 has no per-track title; the track name lives in the handler name.
      "-metadata:s:a:0", `handler_name=${creditLines(config, audioStyle)[0]}`,
    );
  }

  args.push("-t", num(dur), "-movflags", "+faststart", "-f", "mp4", output);
  return args;
}

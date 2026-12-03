// Pure helpers for background music. Shared by the render worker and the web app
// (the app imports this file through src/lib/music.ts), so the credit text is
// defined in exactly one place.

/** @typedef {"cheerful" | "chill" | "none"} AudioStyle */

/** @type {readonly AudioStyle[]} */
export const AUDIO_STYLES = Object.freeze(["cheerful", "chill", "none"]);

/**
 * Map any stored value to a known style. Legacy rows use "static"; anything
 * unknown means no music. (The default for new creations is chosen by the app.)
 * @param {unknown} value
 * @returns {AudioStyle}
 */
export function normalizeAudioStyle(value) {
  return value === "cheerful" || value === "chill" ? value : "none";
}

/**
 * @param {any} config parsed tracks.json
 * @param {unknown} style
 * @returns {any | null} the track entry, or null for "No music"
 */
export function trackFor(config, style) {
  const key = normalizeAudioStyle(style);
  if (key === "none") return null;
  return config.tracks[key] ?? null;
}

/**
 * The exact CC BY 4.0 credit lines for a style, or null for "No music".
 * @param {any} config parsed tracks.json
 * @param {unknown} style
 * @returns {string[] | null}
 */
export function creditLines(config, style) {
  const track = trackFor(config, style);
  if (!track) return null;
  return [
    `"${track.title}" ${track.artist} (${config.license.source})`,
    `Licensed under ${config.license.name}`,
    config.license.url,
  ];
}

/**
 * Credit as one string (lines joined with "\n"), or null for "No music".
 * @param {any} config
 * @param {unknown} style
 * @returns {string | null}
 */
export function creditText(config, style) {
  const lines = creditLines(config, style);
  return lines ? lines.join("\n") : null;
}

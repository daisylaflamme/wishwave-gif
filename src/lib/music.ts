// App-side view of the music config. The tracks and credit text come from the
// render worker so the app, the Legal page and the MP4 metadata never disagree.
import config from "../../render-worker/tracks.json";
import {
  AUDIO_STYLES,
  creditLines as creditLinesFor,
  normalizeAudioStyle,
  type AudioStyle,
  type MusicConfig,
} from "../../render-worker/lib/music.mjs";

export type { AudioStyle };
export { AUDIO_STYLES, normalizeAudioStyle };

export const MUSIC_CONFIG = config as MusicConfig;

export const MUSIC_CREDITS_PATH = "/legal#music-credits";
export const MUSIC_CREDIT_SHORT = "Music by Kevin MacLeod (CC BY 4.0)";

export const MUSIC_OPTIONS: readonly { id: AudioStyle; label: string; icon: string; description: string }[] = [
  { id: "cheerful", label: "Cheerful", icon: "🎉", description: `“${config.tracks.cheerful.title}”` },
  { id: "chill", label: "Chill", icon: "🌿", description: `“${config.tracks.chill.title}”` },
  { id: "none", label: "No music", icon: "🔇", description: "Silent video" },
];

export const DEFAULT_AUDIO_STYLE: AudioStyle = "cheerful";

export type PreviewStyle = Exclude<AudioStyle, "none">;

/**
 * 5-second preview clips (the exact excerpt used in the final MP4), bundled in
 * public/audio/. Regenerate with: node render-worker/scripts/make-previews.mjs
 */
export const MUSIC_PREVIEW_URLS: Record<PreviewStyle, string> = {
  cheerful: `${import.meta.env.BASE_URL}audio/preview-cheerful.mp3`,
  chill: `${import.meta.env.BASE_URL}audio/preview-chill.mp3`,
};

/** Exact CC BY 4.0 credit lines for a style; null for "No music". */
export function creditLines(style: unknown): string[] | null {
  return creditLinesFor(MUSIC_CONFIG, style);
}

/** Credit blocks for every track, in picker order (for the Legal page). */
export function allCredits(): { style: AudioStyle; lines: string[] }[] {
  return (["cheerful", "chill"] as const).map((style) => ({ style, lines: creditLines(style)! }));
}

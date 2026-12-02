export type AudioStyle = "cheerful" | "chill" | "none";

export interface TrackConfig {
  label: string;
  title: string;
  artist: string;
  file: string;
  startSec: number;
  gainDb: number;
}

export interface MusicConfig {
  durationSec: number;
  fadeInSec: number;
  fadeOutSec: number;
  tracks: Record<"cheerful" | "chill", TrackConfig>;
  license: { name: string; url: string; source: string };
}

export const AUDIO_STYLES: readonly AudioStyle[];
export function normalizeAudioStyle(value: unknown): AudioStyle;
export function trackFor(config: MusicConfig, style: unknown): TrackConfig | null;
export function creditLines(config: MusicConfig, style: unknown): string[] | null;
export function creditText(config: MusicConfig, style: unknown): string | null;

export const MOTION_STYLES = [
  {
    id: 'wave' as const,
    label: 'Wave',
    icon: '👋',
    description: 'A natural hand wave',
  },
  {
    id: 'smile' as const,
    label: 'Smile',
    icon: '😊',
    description: 'A warm, subtle smile',
  },
  {
    id: 'dance' as const,
    label: 'Dance',
    icon: '💃',
    description: 'A playful little dance',
  },
  {
    id: 'thumbs_up' as const,
    label: 'Thumbs Up',
    icon: '👍',
    description: 'A confident thumbs up',
  },
  {
    id: 'celebrate' as const,
    label: 'Celebrate',
    icon: '🎉',
    description: 'Cheerful celebration',
  },
  {
    id: 'custom' as const,
    label: 'Custom Motion',
    icon: '✍️',
    description: 'Describe your own subtle motion',
  },
] as const;

export const CUSTOM_MOTION_MAX = 100;

export const CUSTOM_MOTION_BLOCKED_WORDS = [
  'zoom', 'cinematic', 'anime', 'cartoon', 'background',
  'new person', 'extra people', 'weapon', 'explode', 'naked', 'remove clothes',
];

/** Blocked-term message (same text as the server's). */
export const CUSTOM_MOTION_BLOCKED_MESSAGE = "Please describe a movement for the people in the photo. Camera moves, style changes and new people or objects aren't supported.";

/**
 * True if a blocked term starts a word in the text ("zoom", "zoomed", "backgrounds"),
 * but not when it only appears inside another word ("naked" in "snaked").
 * Multi-word terms allow any whitespace between the words.
 */
export function containsBlockedTerm(text: string, terms: readonly string[]): boolean {
  const lowered = text.toLowerCase();
  return terms.some((term) => {
    const pattern = term
      .split(/\s+/)
      .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+");
    return new RegExp(`(?:^|[^\\p{L}\\p{N}])${pattern}`, "u").test(lowered);
  });
}

export function validateCustomMotion(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return 'Please describe the motion you want.';
  if (trimmed.length > CUSTOM_MOTION_MAX) return `Please keep it under ${CUSTOM_MOTION_MAX} characters.`;
  if (containsBlockedTerm(trimmed, CUSTOM_MOTION_BLOCKED_WORDS)) return CUSTOM_MOTION_BLOCKED_MESSAGE;
  return null;
}

export type MotionStyle = typeof MOTION_STYLES[number]['id'];

export const FRAME_STYLES = [
  { id: 'none' as const, label: 'None', icon: '⬜', description: 'No frame' },
  { id: 'celebrate' as const, label: 'Celebrate', icon: '🎊', description: 'Confetti & sparkle' },
  { id: 'elegant' as const, label: 'Elegant', icon: '✨', description: 'Soft gold luxury' },
  { id: 'soft' as const, label: 'Soft Aesthetic', icon: '🌸', description: 'Pastel glow' },
  { id: 'love' as const, label: 'Love', icon: '💖', description: 'Romantic hearts' },
  { id: 'retro' as const, label: 'Retro Fun', icon: '📷', description: 'Polaroid vibes' },
  { id: 'cozy' as const, label: 'Cozy Rustic', icon: '🍂', description: 'Warm rustic paper' },
] as const;

export type FrameStyle = typeof FRAME_STYLES[number]['id'];

export const STATUS_STEPS = [
  { key: 'uploading', label: 'Uploading image' },
  { key: 'generating_video', label: 'Generating motion' },
  { key: 'rendering_final', label: 'Adding music and greeting…' },
  { key: 'finalizing', label: 'Finalizing greeting' },
  { key: 'ready', label: 'Ready!' },
] as const;

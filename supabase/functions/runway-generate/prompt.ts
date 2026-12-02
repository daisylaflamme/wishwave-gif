// Runway prompt building for runway-generate. Pure (no Deno imports) so Vitest
// can check every motion × frame combination against the length limit.

// Runway caps `promptText` at 1000 characters.
export const RUNWAY_PROMPT_MAX = 1000;

// Motions must be clearly visible: Runway takes "subtle"/"keep still" literally
// and then barely moves, so the shared rules ask for clear, natural motion and
// only lock what must not change (identity, camera, scene).
export const PROMPT_BASE =
  "Animate only this photo. Keep the same people, faces, hair, clothing, bodies, background, and framing. Add or duplicate no people, hands, props, or text. Fixed camera: no zoom, crop, pan, or extension. Motion is clear, natural, and realistic for the full 5 seconds. Enhance faces to appear more youthful and flattering, natural and consistent.";

export const MOUTH_CLOSED = "Mouth stays closed. No talking, no lip-sync, no words.";

export const ALL_PEOPLE =
  "If several people are visible, each of them does the action at the same time. Add no one.";

type MotionConfig = { action: string; mouthClosed: boolean };

export const MOTION_CONFIG: Record<string, MotionConfig> = {
  wave: {
    action:
      "ACTION — WAVE: Raise one open hand beside the head, palm toward the camera, and wave it clearly side to side 3 times across the 5 seconds, like greeting a friend. The forearm visibly swings from the elbow. Warm smile.",
    mouthClosed: true,
  },
  smile: {
    action:
      "ACTION — SMILE: Start with a relaxed face, then break into a clear, warm smile that reaches the eyes, with cheeks lifting and a small natural head tilt. Hold the smile to the end.",
    mouthClosed: true,
  },
  dance: {
    action:
      "ACTION — DANCE: Dance happily in place to an upbeat beat for all 5 seconds: arms swing, shoulders bounce, hips sway side to side, knees bounce. Clearly visible; feet stay in place.",
    mouthClosed: true,
  },
  thumbs_up: {
    action:
      "ACTION — THUMBS UP: Raise one hand to chest height and give a clear, confident thumbs-up toward the camera. Hold it for about 2 seconds with a friendly smile; the thumb is clearly visible.",
    mouthClosed: true,
  },
  celebrate: {
    action:
      "ACTION — CELEBRATE: Throw both arms up above the shoulders in a joyful cheer and pump them up twice, with a big happy smile and a slight bounce. Hands stay inside the frame.",
    mouthClosed: true,
  },
};

// Custom motion rules. Must match the app's validateCustomMotion (src/lib/constants.ts);
// a test checks both lists and limits are identical.
export const CUSTOM_MOTION_MAX = 100;
export const CUSTOM_BLOCKED_WORDS = [
  "zoom", "cinematic", "anime", "cartoon", "background",
  "new person", "extra people", "weapon", "explode", "naked", "remove clothes",
];

export const CUSTOM_BLOCKED_MESSAGE = "Please describe a movement for the people in the photo. Camera moves, style changes and new people or objects aren't supported.";

/** Same rule as the app's containsBlockedTerm: a term must start a word ("snaked" is fine, "zoomed" is not). */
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

/** Server-side check of a custom motion prompt. */
export function validateCustomPrompt(input: unknown): { ok: true; prompt: string } | { ok: false; error: string } {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw) return { ok: false, error: "Please describe the motion you want." };
  if (raw.length > CUSTOM_MOTION_MAX) return { ok: false, error: `Custom motion must be under ${CUSTOM_MOTION_MAX} characters.` };
  if (containsBlockedTerm(raw, CUSTOM_BLOCKED_WORDS)) return { ok: false, error: CUSTOM_BLOCKED_MESSAGE };
  return { ok: true, prompt: raw };
}

export function buildCustomAction(userPrompt: string): string {
  return `ACTION: ${userPrompt}. Make this motion clear and natural. Preserve identity, framing, clothing, background, and facial consistency. No new people, objects, text, camera movement, or scene changes.`;
}

export const FRAME_FRAGMENTS: Record<string, string> = {
  celebrate: "festive birthday-style confetti and sparkle",
  elegant: "minimal gold and soft luxury",
  soft: "pastel glow and delicate light",
  love: "soft romantic hearts and warm glow",
  retro: "playful retro film or polaroid-inspired",
  cozy: "warm rustic paper, wood, or autumn-inspired",
};

export function buildFrameSentence(frameStyle?: string): string | null {
  if (!frameStyle || frameStyle === "none") return null;
  const f = FRAME_FRAGMENTS[frameStyle];
  if (!f) return null;
  return `Add a subtle decorative ${f} frame overlay only around the outer edges, not covering faces, bodies, or hands. No text, props, or people; keep the original framing.`;
}

/**
 * Build a Runway prompt guaranteed to fit under RUNWAY_PROMPT_MAX.
 * Priority (most → least important): ACTION, mouth-closed rule, multi-people rule, base scene rules, optional frame overlay.
 * Drops lowest-priority sentences first; never cuts mid-sentence.
 */
export function buildPrompt(motion: string, frameStyle?: string, customAction?: string): string {
  const cfg = MOTION_CONFIG[motion] ?? MOTION_CONFIG.wave;
  const action = customAction ?? cfg.action;
  const parts: string[] = [action];
  if (motion !== "custom" && cfg.mouthClosed) parts.push(MOUTH_CLOSED);
  parts.push(ALL_PEOPLE);
  parts.push(PROMPT_BASE);
  const frame = buildFrameSentence(frameStyle);
  if (frame) parts.push(frame);

  for (let count = parts.length; count >= 1; count--) {
    const candidate = parts.slice(0, count).join(" ").trim();
    if (candidate.length <= RUNWAY_PROMPT_MAX) return candidate;
  }
  const sliced = action.slice(0, RUNWAY_PROMPT_MAX);
  const lastStop = Math.max(sliced.lastIndexOf("."), sliced.lastIndexOf("!"), sliced.lastIndexOf("?"));
  return (lastStop > 0 ? sliced.slice(0, lastStop + 1) : sliced).trim();
}

/**
 * One greeting renderer for every output: the final MP4 (as a transparent PNG
 * the server overlays), animated WebP, GIF and the on-screen preview.
 *
 * The look copies the old CSS preview layer in ResultView: bold white centred
 * text, two text shadows, and a bottom gradient (black 65% → 25% → transparent).
 * All sizes are defined at a 512 px wide reference frame (the preview's
 * max-w-lg) and scale with the output width.
 */

export const MAX_MESSAGE_GRAPHEMES = 80;

export const GREETING_SPEC = Object.freeze({
  referenceWidth: 512,
  fontPx: 20, // Tailwind text-xl
  fontWeight: 700,
  // Tailwind's default sans stack, emoji fonts included.
  fontFamily:
    'ui-sans-serif, system-ui, sans-serif, "Apple Color Emoji", "Segoe UI Emoji", "Segoe UI Symbol", "Noto Color Emoji"',
  lineHeight: 1.25, // leading-tight
  letterSpacingEm: -0.025, // tracking-tight
  padX: 16, // px-4
  padBottom: 16, // pb-4
  padTop: 40, // pt-10
  maxLines: 3,
  shrinkSteps: [1, 0.9, 0.8, 0.7],
  textColor: "#ffffff",
  shadows: [
    { x: 0, y: 2, blur: 8, color: "rgba(0,0,0,0.6)" },
    { x: 0, y: 1, blur: 2, color: "rgba(0,0,0,0.8)" },
  ],
  gradient: [
    { stop: 0, color: "rgba(0,0,0,0)" },
    { stop: 0.5, color: "rgba(0,0,0,0.25)" },
    { stop: 1, color: "rgba(0,0,0,0.65)" },
  ],
});

// Control characters, invisible formatting and bidi overrides. ZWJ (U+200D) and
// variation selectors are kept so emoji sequences like 👨‍👩‍👧 survive.
// eslint-disable-next-line no-control-regex
const STRIP_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u00AD\u061C\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF\uFFF9-\uFFFB]/g;

// Intl.Segmenter isn't in the ES2020 lib typings; describe just what we use.
type GraphemeSegmenter = new (
  locale: undefined,
  opts: { granularity: "grapheme" },
) => { segment(text: string): Iterable<{ segment: string }> };

export function segmentGraphemes(text: string): string[] {
  const Seg = (Intl as unknown as { Segmenter?: GraphemeSegmenter }).Segmenter;
  if (Seg) return Array.from(new Seg(undefined, { granularity: "grapheme" }).segment(text), (s) => s.segment);
  return Array.from(text);
}

/**
 * Normalise a user message before it is drawn, stored in a filename or sent
 * anywhere: NFC, no control/bidi/invisible characters, single spaces, at most
 * 80 user-perceived characters (emoji stay whole).
 */
export function sanitizeMessage(raw: unknown, maxGraphemes = MAX_MESSAGE_GRAPHEMES): string {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .normalize("NFC")
    .replace(/[\t\n\r20282029]/g, " ")
    .replace(STRIP_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  const graphemes = segmentGraphemes(cleaned);
  return graphemes.length > maxGraphemes ? graphemes.slice(0, maxGraphemes).join("").trim() : cleaned;
}

/**
 * Greedy word wrap. Words wider than maxWidth are broken at grapheme
 * boundaries, so no line is ever wider than maxWidth (unless a single
 * grapheme is, which can't be split).
 */
export function wrapLines(text: string, measure: (s: string) => number, maxWidth: number): string[] {
  const lines: string[] = [];
  let current = "";
  const push = () => {
    if (current) lines.push(current);
    current = "";
  };
  for (const word of text.split(" ").filter(Boolean)) {
    const candidate = current ? `${current} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      current = candidate;
      continue;
    }
    push();
    if (measure(word) <= maxWidth) {
      current = word;
      continue;
    }
    // Break an overlong word by graphemes.
    for (const g of segmentGraphemes(word)) {
      if (current && measure(current + g) > maxWidth) push();
      current += g;
    }
  }
  push();
  return lines;
}

export interface GreetingLayout {
  scale: number;
  fontPx: number;
  font: string;
  letterSpacingPx: number;
  lineHeightPx: number;
  lines: string[];
  /** Top of the gradient band. */
  bandTop: number;
  /** Baseline-middle y of the first line (textBaseline = "middle"). */
  firstLineY: number;
  maxTextWidth: number;
}

export function fontFor(fontPx: number): string {
  return `${GREETING_SPEC.fontWeight} ${fontPx}px ${GREETING_SPEC.fontFamily}`;
}

/**
 * Pure layout: pick the largest font step that fits in maxLines, then place
 * the block at the bottom with the preview's padding.
 * `measureAt(text, fontPx)` returns the rendered width.
 */
export function layoutGreeting(
  text: string,
  width: number,
  height: number,
  measureAt: (s: string, fontPx: number) => number,
): GreetingLayout | null {
  const message = sanitizeMessage(text);
  if (!message || width <= 0 || height <= 0) return null;

  const s = GREETING_SPEC;
  const scale = width / s.referenceWidth;
  const maxTextWidth = Math.max(1, width - 2 * s.padX * scale);

  let fontPx = s.fontPx * scale;
  let lines: string[] = [];
  for (const step of s.shrinkSteps) {
    fontPx = s.fontPx * scale * step;
    const px = fontPx;
    lines = wrapLines(message, (t) => measureAt(t, px), maxTextWidth);
    if (lines.length <= s.maxLines) break;
  }

  const lineHeightPx = fontPx * s.lineHeight;
  const blockHeight = lines.length * lineHeightPx;
  const bottom = height - s.padBottom * scale;
  const blockTop = Math.max(0, bottom - blockHeight);
  const bandTop = Math.max(0, blockTop - s.padTop * scale);

  return {
    scale,
    fontPx,
    font: fontFor(fontPx),
    letterSpacingPx: s.letterSpacingEm * fontPx,
    lineHeightPx,
    lines,
    bandTop,
    firstLineY: blockTop + lineHeightPx / 2,
    maxTextWidth,
  };
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function applyFont(ctx: Ctx2D, fontPx: number) {
  ctx.font = fontFor(fontPx);
  if ("letterSpacing" in ctx) {
    (ctx as unknown as { letterSpacing: string }).letterSpacing = `${GREETING_SPEC.letterSpacingEm * fontPx}px`;
  }
}

/** Draw the greeting onto an existing frame (GIF/WebP) or an empty canvas (PNG). */
export function drawGreeting(ctx: Ctx2D, text: string | null | undefined, width: number, height: number): void {
  const layout = layoutGreeting(text ?? "", width, height, (t, px) => {
    applyFont(ctx, px);
    return ctx.measureText(t).width;
  });
  if (!layout) return;

  ctx.save();
  const grad = ctx.createLinearGradient(0, layout.bandTop, 0, height);
  for (const { stop, color } of GREETING_SPEC.gradient) grad.addColorStop(stop, color);
  ctx.fillStyle = grad;
  ctx.fillRect(0, layout.bandTop, width, height - layout.bandTop);

  applyFont(ctx, layout.fontPx);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = GREETING_SPEC.textColor;
  // Canvas has one shadow per draw, so draw once per CSS shadow layer.
  for (const sh of GREETING_SPEC.shadows) {
    ctx.shadowOffsetX = sh.x * layout.scale;
    ctx.shadowOffsetY = sh.y * layout.scale;
    ctx.shadowBlur = sh.blur * layout.scale;
    ctx.shadowColor = sh.color;
    layout.lines.forEach((line, i) => {
      ctx.fillText(line, width / 2, layout.firstLineY + i * layout.lineHeightPx);
    });
  }
  ctx.restore();
}

/** Transparent PNG of just the greeting, at the video's full size (for the server render). */
export async function renderOverlayPng(text: string, width: number, height: number): Promise<Blob> {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D is not available");
    drawGreeting(ctx, text, width, height);
    return canvas.convertToBlob({ type: "image/png" });
  }
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D is not available");
  drawGreeting(ctx, text, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG encoding failed"))), "image/png"),
  );
}

/** Filename-safe label from a message (ASCII letters/digits only). */
export function fileLabelFor(message: string | null | undefined): string {
  return (
    sanitizeMessage(message ?? "")
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/g, "") || "greeting"
  );
}

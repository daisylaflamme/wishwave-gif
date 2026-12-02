import { describe, expect, it } from "vitest";
import { fileLabelFor, GREETING_SPEC, layoutGreeting, sanitizeMessage, segmentGraphemes, wrapLines } from "./greetingOverlay";

// Deterministic fake measure: every grapheme is `px * 0.6` wide.
const graphemes = (s: string) => segmentGraphemes(s).length;
const measureAt = (s: string, px: number) => graphemes(s) * px * 0.6;

describe("sanitizeMessage", () => {
  it("strips control characters, bidi overrides and invisible characters", () => {
    expect(sanitizeMessage("Hi\u0000 there\u0007")).toBe("Hi there");
    expect(sanitizeMessage("abc‮evil‬")).toBe("abcevil");
    expect(sanitizeMessage("a⁦b⁩c​d﻿")).toBe("abcd");
  });

  it("turns newlines and tabs into single spaces and trims", () => {
    expect(sanitizeMessage("  Happy\n\nBirthday\t!  ")).toBe("Happy Birthday !");
  });

  it("normalizes accents to NFC", () => {
    const decomposed = "Zoë cumpleaños";
    expect(sanitizeMessage(decomposed)).toBe("Zoë cumpleaños");
    expect(sanitizeMessage(decomposed)).toHaveLength(14);
  });

  it("keeps emoji sequences whole (ZWJ, skin tone, flags)", () => {
    const s = "Family 👨‍👩‍👧 👍🏽 🇫🇷 🎂";
    expect(sanitizeMessage(s)).toBe(s);
  });

  it("caps at 80 graphemes without cutting an emoji in half", () => {
    const long = "🎉".repeat(100);
    const out = sanitizeMessage(long);
    expect(graphemes(out)).toBe(80);
    expect(out).toBe("🎉".repeat(80));
  });

  it("leaves filter/shell metacharacters as plain text (they're only ever drawn)", () => {
    expect(sanitizeMessage("a'; drawtext=text=%{pwn}:$(rm -rf) `x`")).toBe("a'; drawtext=text=%{pwn}:$(rm -rf) `x`");
  });

  it("returns empty string for non-strings", () => {
    expect(sanitizeMessage(undefined)).toBe("");
    expect(sanitizeMessage(42)).toBe("");
  });
});

describe("wrapLines", () => {
  const measure = (s: string) => graphemes(s) * 10;

  it("wraps at spaces", () => {
    expect(wrapLines("Happy birthday dear friend", measure, 150)).toEqual(["Happy birthday", "dear friend"]);
  });

  it("breaks words longer than a line at grapheme boundaries", () => {
    const lines = wrapLines("Supercalifragilisticexpialidocious", measure, 100);
    expect(lines.every((l) => measure(l) <= 100)).toBe(true);
    expect(lines.join("")).toBe("Supercalifragilisticexpialidocious");
  });

  it("never splits an emoji", () => {
    const lines = wrapLines("👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧👨‍👩‍👧", measure, 25);
    expect(lines).toEqual(["👨‍👩‍👧👨‍👩‍👧", "👨‍👩‍👧👨‍👩‍👧"]);
  });

  it("handles accented and emoji messages", () => {
    const lines = wrapLines("Zoë 🎂 ¡Feliz cumpleaños!", measure, 120);
    expect(lines).toEqual(["Zoë 🎂 ¡Feliz", "cumpleaños!"]);
  });
});

describe("layoutGreeting", () => {
  it("returns null for empty messages", () => {
    expect(layoutGreeting("   ", 512, 512, measureAt)).toBeNull();
  });

  it("matches the preview spec at the 512 px reference width", () => {
    const l = layoutGreeting("Hi!", 512, 512, measureAt)!;
    expect(l.fontPx).toBe(20);
    expect(l.lineHeightPx).toBe(25);
    expect(l.lines).toEqual(["Hi!"]);
    // block bottom sits 16 px above the frame bottom, gradient starts 40 px above the text
    expect(l.firstLineY + l.lineHeightPx / 2).toBe(512 - 16);
    expect(l.bandTop).toBe(512 - 16 - 25 - 40);
  });

  it("scales with the video width (1280 wide → 2.5×)", () => {
    const l = layoutGreeting("Hi!", 1280, 720, measureAt)!;
    expect(l.fontPx).toBe(50);
    expect(l.maxTextWidth).toBe(1280 - 2 * 16 * 2.5);
  });

  it("shrinks long messages to fit in 3 lines and never overflows the width", () => {
    const msg = "Happy birthday to the most wonderful friend in the whole world, Zoë! 🎂🎉 ¡Feliz!";
    // Wide glyphs (1 em each, like bold W or emoji) so 80 characters need more than 3 lines at full size.
    const wide = (s: string, px: number) => graphemes(s) * px;
    const l = layoutGreeting(msg, 512, 512, wide)!;
    expect(l.lines.length).toBeLessThanOrEqual(GREETING_SPEC.maxLines);
    expect(l.fontPx).toBeLessThan(20);
    expect(l.fontPx).toBeGreaterThanOrEqual(20 * 0.7);
    for (const line of l.lines) expect(wide(line, l.fontPx)).toBeLessThanOrEqual(l.maxTextWidth);
    expect(l.bandTop).toBeGreaterThanOrEqual(0);
  });

  it("stays inside the frame for an 80-character unbroken string on a narrow video", () => {
    const l = layoutGreeting("W".repeat(80), 256, 456, measureAt)!;
    for (const line of l.lines) expect(measureAt(line, l.fontPx)).toBeLessThanOrEqual(l.maxTextWidth);
    expect(l.bandTop).toBeGreaterThanOrEqual(0);
  });
});

describe("fileLabelFor", () => {
  it("makes ASCII slugs", () => {
    expect(fileLabelFor("Zoë 🎂 ¡Feliz cumpleaños!")).toBe("zoe-feliz-cumpleanos");
    expect(fileLabelFor("🎉🎉")).toBe("greeting");
    expect(fileLabelFor(null)).toBe("greeting");
    expect(fileLabelFor("../../etc/passwd")).toBe("etc-passwd");
  });
});

import { describe, expect, it } from "vitest";
import {
  ALL_PEOPLE,
  buildCustomAction,
  CUSTOM_BLOCKED_WORDS,
  CUSTOM_MOTION_MAX,
  validateCustomPrompt,
  buildFrameSentence,
  buildPrompt,
  FRAME_FRAGMENTS,
  MOTION_CONFIG,
  MOUTH_CLOSED,
  PROMPT_BASE,
  RUNWAY_PROMPT_MAX,
} from "./prompt.ts";

const MOTIONS = Object.keys(MOTION_CONFIG);
const FRAMES = ["none", ...Object.keys(FRAME_FRAGMENTS)];
const LONGEST_CUSTOM = "x".repeat(100); // CUSTOM_MOTION_MAX in index.ts

describe("Runway prompts", () => {
  it("cover every motion the app offers", () => {
    expect(MOTIONS.sort()).toEqual(["celebrate", "dance", "smile", "thumbs_up", "wave"]);
  });

  for (const motion of MOTIONS) {
    for (const frame of FRAMES) {
      it(`${motion} + ${frame} frame fits in ${RUNWAY_PROMPT_MAX} chars with nothing dropped`, () => {
        const p = buildPrompt(motion, frame);
        expect(p.length).toBeLessThanOrEqual(RUNWAY_PROMPT_MAX);
        // Every part is present, so the length guard never had to cut anything.
        expect(p).toContain(MOTION_CONFIG[motion].action);
        expect(p).toContain(MOUTH_CLOSED);
        expect(p).toContain(ALL_PEOPLE);
        expect(p).toContain(PROMPT_BASE);
        const frameSentence = buildFrameSentence(frame);
        if (frameSentence) expect(p.endsWith(frameSentence)).toBe(true);
      });
    }
  }

  for (const frame of FRAMES) {
    it(`longest custom motion + ${frame} frame fits with nothing dropped`, () => {
      const custom = buildCustomAction(LONGEST_CUSTOM);
      const p = buildPrompt("custom", frame, custom);
      expect(p.length).toBeLessThanOrEqual(RUNWAY_PROMPT_MAX);
      expect(p).toContain(custom);
      expect(p).toContain(PROMPT_BASE);
    });
  }

  it("asks for clear motion (no 'subtle'/'slightly'/'keep still' in motion text)", () => {
    const motionText = [PROMPT_BASE, ...MOTIONS.map((m) => MOTION_CONFIG[m].action), buildCustomAction("wave")].join(" ");
    expect(motionText).not.toMatch(/\bsubtle\b|\bslightly\b|mostly still|minimal/i);
    expect(MOTION_CONFIG.wave.action).toMatch(/side to side/);
    expect(MOTION_CONFIG.wave.action).toMatch(/3 times/);
  });

  it("keeps the youthful-faces instruction (without 'slightly')", () => {
    expect(PROMPT_BASE).toContain("Enhance faces to appear more youthful and flattering, natural and consistent.");
  });

  it("still drops the lowest-priority parts first if a prompt were too long", () => {
    const p = buildPrompt("custom", "celebrate", `ACTION: ${"long ".repeat(150)}.`);
    expect(p.length).toBeLessThanOrEqual(RUNWAY_PROMPT_MAX);
    expect(p.startsWith("ACTION:")).toBe(true);
    expect(p).not.toContain("frame overlay");
  });

  it("falls back to wave for unknown motions", () => {
    expect(buildPrompt("moonwalk")).toContain(MOTION_CONFIG.wave.action);
  });
});

describe("validateCustomPrompt (server)", () => {
  it("rejects missing, non-string and blank input", () => {
    for (const v of [undefined, null, 42, {}, "", "   "]) {
      expect(validateCustomPrompt(v)).toEqual({ ok: false, error: "Please describe the motion you want." });
    }
  });

  it("trims and enforces the 100-character limit", () => {
    expect(validateCustomPrompt(`  ${"a".repeat(100)}  `)).toEqual({ ok: true, prompt: "a".repeat(100) });
    expect(validateCustomPrompt("a".repeat(101))).toEqual({ ok: false, error: `Custom motion must be under ${CUSTOM_MOTION_MAX} characters.` });
  });

  it.each(CUSTOM_BLOCKED_WORDS)("blocks %s (any case)", (word) => {
    expect(validateCustomPrompt(`smile and ${word.toUpperCase()}`)).toEqual({
      ok: false,
      error: "Please describe only subtle motion for the existing photo.",
    });
  });

  it("accepted prompts go into the custom action unchanged", () => {
    const check = validateCustomPrompt("  wave twice  ");
    expect(check).toEqual({ ok: true, prompt: "wave twice" });
    if (check.ok) expect(buildCustomAction(check.prompt)).toContain("ACTION: wave twice.");
  });
});

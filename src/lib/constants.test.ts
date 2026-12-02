import { describe, expect, it } from "vitest";
import { CUSTOM_MOTION_BLOCKED_MESSAGE, CUSTOM_MOTION_BLOCKED_WORDS, CUSTOM_MOTION_MAX, validateCustomMotion } from "./constants";
import {
  CUSTOM_BLOCKED_MESSAGE as SERVER_BLOCKED_MESSAGE,
  CUSTOM_BLOCKED_WORDS as SERVER_BLOCKED_WORDS,
  CUSTOM_MOTION_MAX as SERVER_MAX,
  validateCustomPrompt,
} from "../../supabase/functions/runway-generate/prompt.ts";

describe("validateCustomMotion (app)", () => {
  it("requires a description", () => {
    expect(validateCustomMotion("")).toBe("Please describe the motion you want.");
    expect(validateCustomMotion("   \n\t ")).toBe("Please describe the motion you want.");
  });

  it("allows exactly 100 characters (after trimming) and rejects 101", () => {
    expect(validateCustomMotion("a".repeat(100))).toBeNull();
    expect(validateCustomMotion(`  ${"a".repeat(100)}  `)).toBeNull();
    expect(validateCustomMotion("a".repeat(101))).toBe("Please keep it under 100 characters.");
  });

  it.each(CUSTOM_MOTION_BLOCKED_WORDS)("blocks %s", (word) => {
    expect(validateCustomMotion(`gentle smile then ${word}`)).toBe(CUSTOM_MOTION_BLOCKED_MESSAGE);
  });

  it("is case-insensitive", () => {
    expect(validateCustomMotion("ZOOM in slowly")).not.toBeNull();
    expect(validateCustomMotion("Remove Clothes")).not.toBeNull();
  });

  it("blocks terms at the start of a word, including inflections", () => {
    for (const s of ["zoomed in", "slow zooming", "change the backgrounds", "a cartoonish style", "it explodes", "two weapons"]) {
      expect(validateCustomMotion(s)).toBe(CUSTOM_MOTION_BLOCKED_MESSAGE);
    }
  });

  it("does not block terms hidden inside other words", () => {
    for (const s of ["arms snaked around each other", "a kazoom-style wave", "wave at the camera"]) {
      expect(validateCustomMotion(s)).toBeNull();
    }
  });

  it("matches multi-word terms across extra spaces and punctuation before them", () => {
    expect(validateCustomMotion("add a new   person")).toBe(CUSTOM_MOTION_BLOCKED_MESSAGE);
    expect(validateCustomMotion("smile,new person")).toBe(CUSTOM_MOTION_BLOCKED_MESSAGE);
    expect(validateCustomMotion("a newer personality")).toBeNull();
  });

  it("explains what isn't supported instead of asking for subtle motion", () => {
    expect(CUSTOM_MOTION_BLOCKED_MESSAGE).not.toMatch(/subtle/i);
    expect(CUSTOM_MOTION_BLOCKED_MESSAGE).toMatch(/Camera moves, style changes/);
  });

  it("accepts ordinary motions", () => {
    for (const ok of ["gentle smile and wave at camera", "nod twice and laugh", "blow a kiss", "animate a happy dance"]) {
      expect(validateCustomMotion(ok)).toBeNull();
    }
  });
});

describe("app and server custom-motion rules agree", () => {
  it("same limit, same blocklist and same message", () => {
    expect(SERVER_BLOCKED_MESSAGE).toBe(CUSTOM_MOTION_BLOCKED_MESSAGE);
    expect(SERVER_MAX).toBe(CUSTOM_MOTION_MAX);
    expect([...SERVER_BLOCKED_WORDS].sort()).toEqual([...CUSTOM_MOTION_BLOCKED_WORDS].sort());
  });

  it.each([
    "",
    "   ",
    "a".repeat(100),
    "a".repeat(101),
    "slow ZOOM",
    "wave hello",
    "extra people dancing",
    "arms snaked around",
    "zoomed",
    "new   person",
  ])("same verdict for %j", (input) => {
    expect(validateCustomPrompt(input).ok).toBe(validateCustomMotion(input) === null);
  });
});

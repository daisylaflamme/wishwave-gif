import { describe, expect, it } from "vitest";
import { CUSTOM_MOTION_BLOCKED_WORDS, CUSTOM_MOTION_MAX, validateCustomMotion } from "./constants";
import {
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
    expect(validateCustomMotion(`gentle smile then ${word}`)).toBe("Please describe only subtle motion for the existing photo.");
  });

  it("is case-insensitive", () => {
    expect(validateCustomMotion("ZOOM in slowly")).not.toBeNull();
    expect(validateCustomMotion("Remove Clothes")).not.toBeNull();
  });

  it("matches substrings (current behaviour: 'backgrounds' and 'zoomed' are blocked too)", () => {
    expect(validateCustomMotion("look at the backgrounds")).not.toBeNull();
    expect(validateCustomMotion("zoomed")).not.toBeNull();
  });

  it("accepts ordinary motions", () => {
    for (const ok of ["gentle smile and wave at camera", "nod twice and laugh", "blow a kiss", "animate a happy dance"]) {
      expect(validateCustomMotion(ok)).toBeNull();
    }
  });
});

describe("app and server custom-motion rules agree", () => {
  it("same limit and same blocklist", () => {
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
  ])("same verdict for %j", (input) => {
    expect(validateCustomPrompt(input).ok).toBe(validateCustomMotion(input) === null);
  });
});

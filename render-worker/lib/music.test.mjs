import { describe, expect, it } from "vitest";
import config from "../tracks.json";
import { creditLines, creditText, normalizeAudioStyle } from "./music.mjs";

describe("music credits per audio_style", () => {
  it("gives the exact Pinball Spring credit for cheerful", () => {
    expect(creditText(config, "cheerful")).toBe(
      '"Pinball Spring" Kevin MacLeod (incompetech.com)\n' +
        "Licensed under Creative Commons: By Attribution 4.0 License\n" +
        "http://creativecommons.org/licenses/by/4.0/",
    );
  });

  it("gives the exact Carefree credit for chill", () => {
    expect(creditLines(config, "chill")).toEqual([
      '"Carefree" Kevin MacLeod (incompetech.com)',
      "Licensed under Creative Commons: By Attribution 4.0 License",
      "http://creativecommons.org/licenses/by/4.0/",
    ]);
  });

  it.each(["none", "static", "", undefined, null, "CHEERFUL", "../etc/passwd"])(
    "gives no credit for %s",
    (style) => {
      expect(creditText(config, style)).toBeNull();
      expect(creditLines(config, style)).toBeNull();
    },
  );

  it("normalizes unknown styles to none", () => {
    expect(normalizeAudioStyle("cheerful")).toBe("cheerful");
    expect(normalizeAudioStyle("chill")).toBe("chill");
    expect(normalizeAudioStyle("static")).toBe("none");
    expect(normalizeAudioStyle(42)).toBe("none");
  });
});

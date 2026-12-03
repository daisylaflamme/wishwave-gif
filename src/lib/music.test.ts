import { describe, expect, it } from "vitest";
import { allCredits, creditLines, DEFAULT_AUDIO_STYLE, MUSIC_OPTIONS } from "./music";

describe("app music credits", () => {
  it("lists both tracks with the exact required text", () => {
    expect(allCredits().map((c) => c.lines.join("\n"))).toEqual([
      '"Pinball Spring" Kevin MacLeod (incompetech.com)\nLicensed under Creative Commons: By Attribution 4.0 License\nhttp://creativecommons.org/licenses/by/4.0/',
      '"Carefree" Kevin MacLeod (incompetech.com)\nLicensed under Creative Commons: By Attribution 4.0 License\nhttp://creativecommons.org/licenses/by/4.0/',
    ]);
  });

  it("has no credit for No music or the legacy 'static' value", () => {
    expect(creditLines("none")).toBeNull();
    expect(creditLines("static")).toBeNull();
  });

  it("offers Chill, Cheerful and No music", () => {
    expect(MUSIC_OPTIONS.map((o) => o.label)).toEqual(["Chill", "Cheerful", "No music"]);
  });

  it("starts on Chill", () => {
    expect(DEFAULT_AUDIO_STYLE).toBe("chill");
  });
});

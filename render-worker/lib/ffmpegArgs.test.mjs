import { describe, expect, it } from "vitest";
import config from "../tracks.json";
import { buildFfmpegArgs, buildPreviewArgs, musicFilter } from "./ffmpegArgs.mjs";

const base = { input: "/tmp/in.mp4", output: "/tmp/out.mp4", durationSec: 5, config, audioDir: "/app" };
const valueAfter = (args, flag, from = 0) => args[args.indexOf(flag, from) + 1];
const allValuesAfter = (args, flag) => args.flatMap((a, i) => (a === flag ? [args[i + 1]] : []));

describe("buildFfmpegArgs", () => {
  it("overlay + cheerful: burns PNG, mixes trimmed/faded music, writes credit", () => {
    const args = buildFfmpegArgs({ ...base, overlay: "/tmp/overlay.png", audioStyle: "cheerful" });
    expect(allValuesAfter(args, "-i")).toEqual(["/tmp/in.mp4", "/tmp/overlay.png", "/app/audio/cheerful-pinball-spring.mp3"]);
    expect(valueAfter(args, "-ss")).toBe("17");
    const graph = valueAfter(args, "-filter_complex");
    expect(graph).toContain("[1:v][0:v]scale2ref=w=iw:h=ih[ov][base]");
    expect(graph).toContain("[base][ov]overlay=0:0");
    expect(graph).toContain("[2:a]atrim=0:5,");
    expect(graph).toContain("volume=-6.2dB");
    expect(graph).toContain("afade=t=in:st=0:d=0.05");
    expect(graph).toContain("afade=t=out:st=4.2:d=0.8");
    expect(valueAfter(args, "-c:v")).toBe("libx264");
    expect(valueAfter(args, "-c:a")).toBe("aac");
    expect(args).toContain("comment=\"Pinball Spring\" Kevin MacLeod (incompetech.com)\nLicensed under Creative Commons: By Attribution 4.0 License\nhttp://creativecommons.org/licenses/by/4.0/");
    expect(valueAfter(args, "-metadata:s:a:0")).toBe('handler_name="Pinball Spring" Kevin MacLeod (incompetech.com)');
    expect(args.at(-1)).toBe("/tmp/out.mp4");
  });

  it("music only (chill, no greeting): copies video, audio input is #1", () => {
    const args = buildFfmpegArgs({ ...base, audioStyle: "chill" });
    expect(allValuesAfter(args, "-i")).toEqual(["/tmp/in.mp4", "/app/audio/chill-carefree.mp3"]);
    expect(valueAfter(args, "-c:v")).toBe("copy");
    expect(valueAfter(args, "-filter_complex")).toMatch(/^\[1:a\]atrim/);
    expect(valueAfter(args, "-filter_complex")).toContain("volume=3.7dB");
    expect(valueAfter(args, "-ss")).toBe("0");
    expect(args.some((a) => a.startsWith('comment="Carefree"'))).toBe(true);
  });

  it("greeting only (No music): no audio stream and no credit metadata", () => {
    const args = buildFfmpegArgs({ ...base, overlay: "/tmp/overlay.png", audioStyle: "none" });
    expect(args).toContain("-an");
    expect(args).not.toContain("-ss");
    expect(args.some((a) => a.startsWith("comment="))).toBe(false);
    expect(args).not.toContain("-metadata:s:a:0");
    expect(valueAfter(args, "-filter_complex")).not.toContain(":a]");
  });

  it("always strips source metadata and sets a neutral title", () => {
    const args = buildFfmpegArgs({ ...base, audioStyle: "cheerful" });
    expect(valueAfter(args, "-map_metadata")).toBe("-1");
    expect(args).toContain("title=GifSpark greeting");
    expect(args).toContain("+faststart");
  });

  it("uses the probed duration for trim, fade and output length", () => {
    const args = buildFfmpegArgs({ ...base, durationSec: 4.04, audioStyle: "cheerful" });
    expect(valueAfter(args, "-filter_complex")).toContain("atrim=0:4.04,");
    expect(valueAfter(args, "-filter_complex")).toContain("afade=t=out:st=3.24:d=0.8");
    expect(valueAfter(args, "-t", args.indexOf("-map"))).toBe("4.04");
  });

  it("clamps silly durations", () => {
    const args = buildFfmpegArgs({ ...base, durationSec: 9999, audioStyle: "chill" });
    expect(valueAfter(args, "-filter_complex")).toContain("atrim=0:15,");
  });

  it("filter graph only contains constants (no path or user text)", () => {
    const args = buildFfmpegArgs({ ...base, overlay: "/tmp/x';drawtext=text=pwn.png", audioStyle: "cheerful" });
    const graph = valueAfter(args, "-filter_complex");
    expect(graph).not.toContain("drawtext");
    expect(graph).not.toContain("/tmp");
    expect(graph).toMatch(/^[\w[\]:=.,;\-]+$/);
  });

  it("treats unknown styles as No music", () => {
    const args = buildFfmpegArgs({ ...base, overlay: "/tmp/o.png", audioStyle: "static" });
    expect(args).toContain("-an");
  });
});

describe("music previews match the final mix", () => {
  it.each(["cheerful", "chill"])("%s preview uses the same start, chain and credit as the MP4", (style) => {
    const preview = buildPreviewArgs({ audioStyle: style, config, audioDir: "/app", output: "/out/p.mp3" });
    const final = buildFfmpegArgs({ ...base, audioStyle: style, durationSec: config.durationSec });
    const track = config.tracks[style];
    expect(valueAfter(preview, "-ss")).toBe(String(track.startSec));
    expect(valueAfter(final, "-filter_complex")).toContain(`]${musicFilter(track, config, config.durationSec)}[a]`);
    expect(valueAfter(preview, "-af")).toBe(musicFilter(track, config, config.durationSec));
    expect(preview.find((a) => a.startsWith("comment="))).toBe(final.find((a) => a.startsWith("comment=")));
    expect(preview.at(-1)).toBe("/out/p.mp3");
  });

  it("has no preview for No music", () => {
    expect(() => buildPreviewArgs({ audioStyle: "none", config, audioDir: "/app", output: "x" })).toThrow();
  });
});

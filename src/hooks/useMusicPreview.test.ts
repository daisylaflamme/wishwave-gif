import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMusicPreview } from "./useMusicPreview";

function setup() {
  const audio = document.createElement("audio");
  const play = vi.spyOn(audio, "play").mockResolvedValue(undefined);
  const pause = vi.spyOn(audio, "pause").mockImplementation(() => {});
  const hook = renderHook(() => useMusicPreview());
  hook.result.current.audioRef.current = audio;
  return { audio, play, pause, hook };
}

describe("useMusicPreview", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("plays the chosen preview and stops it on a second tap", async () => {
    const { audio, play, pause, hook } = setup();
    await act(async () => hook.result.current.toggle("cheerful"));
    expect(audio.src).toMatch(/\/audio\/preview-cheerful\.mp3$/);
    expect(play).toHaveBeenCalledTimes(1);
    expect(hook.result.current.playingId).toBe("cheerful");

    await act(async () => hook.result.current.toggle("cheerful"));
    expect(pause).toHaveBeenCalled();
    expect(hook.result.current.playingId).toBeNull();
  });

  it("switching tracks replaces the current one (only one plays)", async () => {
    const { audio, play, pause, hook } = setup();
    await act(async () => hook.result.current.toggle("cheerful"));
    await act(async () => hook.result.current.toggle("chill"));
    expect(audio.src).toMatch(/preview-chill\.mp3$/);
    expect(play).toHaveBeenCalledTimes(2);
    expect(pause.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(hook.result.current.playingId).toBe("chill");
  });

  it("returns to idle when the clip ends or playback is blocked", async () => {
    const { play, hook } = setup();
    await act(async () => hook.result.current.toggle("chill"));
    act(() => hook.result.current.onEnded());
    expect(hook.result.current.playingId).toBeNull();

    play.mockRejectedValueOnce(new Error("NotAllowedError"));
    await act(async () => hook.result.current.toggle("cheerful"));
    expect(hook.result.current.playingId).toBeNull();
  });

  it("stop() always resets", async () => {
    const { hook } = setup();
    await act(async () => hook.result.current.toggle("cheerful"));
    act(() => hook.result.current.stop());
    expect(hook.result.current.playingId).toBeNull();
  });
});

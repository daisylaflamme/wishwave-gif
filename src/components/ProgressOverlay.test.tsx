import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProgressOverlay } from "./ProgressOverlay";

/** Records every text the polite live region shows (what a screen reader would announce). */
function watchLiveRegion() {
  const announced: string[] = [];
  const region = screen.getByRole("status");
  const observer = new MutationObserver(() => announced.push(region.textContent ?? ""));
  observer.observe(region, { childList: true, characterData: true, subtree: true });
  return { announced, region, stop: () => observer.disconnect() };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe("ProgressOverlay", () => {
  it("is a labelled modal dialog that takes focus", () => {
    render(<ProgressOverlay currentStatus="uploading" />);
    const dialog = screen.getByRole("dialog", { name: "Creating your greeting..." });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveFocus();
  });

  it("announces each step once, not on every re-render (progress ticks)", async () => {
    const { rerender } = render(<ProgressOverlay currentStatus="uploading" />);
    const live = watchLiveRegion();
    expect(live.region).toHaveTextContent("Uploading image");
    expect(live.region).toHaveAttribute("aria-live", "polite");

    // Many re-renders on the same step (e.g. parent state updates) change nothing.
    for (let i = 0; i < 5; i++) rerender(<ProgressOverlay currentStatus="uploading" />);
    await flush();
    expect(live.announced).toEqual([]);

    for (const status of ["generating_video", "generating_video", "rendering_final", "rendering_final", "finalizing"]) {
      rerender(<ProgressOverlay currentStatus={status} />);
      await flush();
    }
    live.stop();
    expect(live.announced).toEqual(["Generating motion", "Adding music and greeting…", "Finalizing greeting"]);
  });

  it("announces an error once", async () => {
    const { rerender } = render(<ProgressOverlay currentStatus="generating_video" />);
    const live = watchLiveRegion();
    rerender(<ProgressOverlay currentStatus="generating_video" error="Video generation failed." />);
    rerender(<ProgressOverlay currentStatus="generating_video" error="Video generation failed." />);
    await flush();
    live.stop();
    expect(live.announced).toEqual(["Something went wrong. Video generation failed."]);
  });

  it("keeps Tab inside while generating", () => {
    render(<ProgressOverlay currentStatus="uploading" />);
    const dialog = screen.getByRole("dialog");
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    dialog.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
  });
});

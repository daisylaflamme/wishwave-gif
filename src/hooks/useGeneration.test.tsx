import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// --- Mocks: Supabase client, final render, session history ---
const invoke = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: vi.fn(async () => ({ data: { session: { user: { id: "user-1" } } } })) },
    storage: {
      from: () => ({
        upload: vi.fn(async () => ({ error: null })),
        createSignedUrl: vi.fn(async () => ({ data: { signedUrl: "https://x/upload.jpg?token=t" }, error: null })),
      }),
    },
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => ({ data: { id: "gen-1" }, error: null }) }) }),
    }),
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
  },
}));
const ensureFinalVideo = vi.fn();
vi.mock("@/lib/finalVideo", () => ({ ensureFinalVideo: (...a: unknown[]) => ensureFinalVideo(...a) }));
vi.mock("@/lib/sessionGenerations", () => ({ addSessionGenerationId: vi.fn() }));

import { useGeneration } from "./useGeneration";

function setup() {
  const queryClient = new QueryClient();
  const invalidate = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(() => useGeneration(), { wrapper });
  const creditRefreshes = () => invalidate.mock.calls.filter(([f]) => JSON.stringify(f?.queryKey) === '["user_credits"]').length;
  return { hook, creditRefreshes };
}

const file = new File(["x"], "me.jpg", { type: "image/jpeg" });

/** Run generate() while advancing the 5 s poll timers. */
async function runGenerate(hook: ReturnType<typeof setup>["hook"]) {
  await act(async () => {
    const p = hook.result.current.generate(file, "Hi", "wave", "cheerful");
    await vi.runAllTimersAsync();
    await p;
  });
}

const fnName = (call: unknown[]) => call[0] as string;

describe("useGeneration — credits and failures", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    invoke.mockReset();
    ensureFinalVideo.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it("happy path: ready with the final video; credits are not touched by the client", async () => {
    invoke.mockImplementation(async (name: string) =>
      name === "runway-generate"
        ? { data: { jobId: "job-1" }, error: null }
        : { data: { status: "SUCCEEDED", videoUrl: "https://x/raw.mp4" }, error: null },
    );
    ensureFinalVideo.mockResolvedValue({ finalUrl: "https://x/final.mp4", renderError: null });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.status).toBe("ready");
    expect(hook.result.current.result).toMatchObject({ generationId: "gen-1", finalUrl: "https://x/final.mp4", audioStyle: "cheerful" });
    expect(creditRefreshes()).toBe(0);
    expect(invoke.mock.calls.map(fnName)).toEqual(["runway-generate", "runway-poll"]);
  });

  it("Runway rejects the job: shows the server's 'refunded' message and refreshes credits", async () => {
    invoke.mockResolvedValue({
      data: { error: "Video generation failed. Your credit has been refunded — please try again with a different photo.", refunded: true },
      error: null,
    });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.status).toBe("idle");
    expect(hook.result.current.error).toMatch(/credit has been refunded/);
    expect(creditRefreshes()).toBe(1);
    expect(invoke.mock.calls.map(fnName)).toEqual(["runway-generate"]); // never polls
  });

  it("out of credits (HTTP 402): current behaviour shows a generic error and does not refresh credits", async () => {
    // supabase-js turns non-2xx responses into `error`, so the server's friendly text is not shown.
    invoke.mockResolvedValue({ data: null, error: { message: "Edge Function returned a non-2xx status code" } });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toBe("Video generation failed: Edge Function returned a non-2xx status code");
    expect(creditRefreshes()).toBe(0);
  });

  it("Runway fails later (poll FAILED): error shown, no refund/credit refresh (known gap)", async () => {
    invoke.mockImplementation(async (name: string) =>
      name === "runway-generate" ? { data: { jobId: "job-1" }, error: null } : { data: { status: "FAILED" }, error: null },
    );
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toBe("Video generation failed. Try with a different photo.");
    expect(creditRefreshes()).toBe(0);
    expect(ensureFinalVideo).not.toHaveBeenCalled();
  });

  it("gives up after 60 polls (5 minutes) with a timeout error", async () => {
    invoke.mockImplementation(async (name: string) =>
      name === "runway-generate" ? { data: { jobId: "job-1" }, error: null } : { data: { status: "RUNNING" }, error: null },
    );
    const { hook } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toBe("Video generation timed out");
    expect(invoke.mock.calls.filter((c) => fnName(c) === "runway-poll")).toHaveLength(60);
  });

  it("a failed music/greeting render never fails the generation (no credit effect)", async () => {
    invoke.mockImplementation(async (name: string) =>
      name === "runway-generate"
        ? { data: { jobId: "job-1" }, error: null }
        : { data: { status: "SUCCEEDED", videoUrl: "https://x/raw.mp4" }, error: null },
    );
    ensureFinalVideo.mockResolvedValue({ finalUrl: null, renderError: "We couldn't add the music and greeting this time." });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.status).toBe("ready");
    expect(hook.result.current.result?.finalUrl).toBeNull();
    expect(hook.result.current.result?.renderError).toMatch(/couldn't add the music/);
    expect(creditRefreshes()).toBe(0);
  });
});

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

  it("out of credits (HTTP 402): shows the server's message and refreshes the balance", async () => {
    // supabase-js reports non-2xx as `error`; the body is read back from error.context.
    const context = new Response(JSON.stringify({ error: "You're out of GIF credits. Please buy more to continue.", outOfCredits: true }), {
      status: 402,
      headers: { "content-type": "application/json" },
    });
    invoke.mockResolvedValue({ data: null, error: { message: "Edge Function returned a non-2xx status code", context } });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toBe("You're out of GIF credits. Please buy more to continue.");
    expect(creditRefreshes()).toBe(1);
  });

  it("other non-2xx without a readable body keeps the generic message", async () => {
    invoke.mockResolvedValue({ data: null, error: { message: "Edge Function returned a non-2xx status code" } });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toBe("Video generation failed: Edge Function returned a non-2xx status code");
    expect(creditRefreshes()).toBe(0);
  });

  it("Runway fails later (poll FAILED): shows the refund message and refreshes credits", async () => {
    invoke.mockImplementation(async (name: string) =>
      name === "runway-generate"
        ? { data: { jobId: "job-1" }, error: null }
        : { data: { status: "FAILED", refunded: true, error: "Video generation failed. Your credit has been refunded — please try again with a different photo." }, error: null },
    );
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toMatch(/credit has been refunded/);
    expect(creditRefreshes()).toBe(1);
    expect(ensureFinalVideo).not.toHaveBeenCalled();
  });

  it("older server without a refund message still shows a clear error", async () => {
    invoke.mockImplementation(async (name: string) =>
      name === "runway-generate" ? { data: { jobId: "job-1" }, error: null } : { data: { status: "FAILED" }, error: null },
    );
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.error).toBe("Video generation failed. Try with a different photo.");
    expect(creditRefreshes()).toBe(0);
  });

  it("after 60 polls (5 minutes) it abandons the job: refund message + credit refresh", async () => {
    invoke.mockImplementation(async (name: string, opts: { body: { abandon?: boolean } }) => {
      if (name === "runway-generate") return { data: { jobId: "job-1" }, error: null };
      if (opts.body.abandon) {
        return { data: { status: "ABANDONED", refunded: true, error: "This took longer than expected, so we stopped it. Your credit has been refunded — please try again." }, error: null };
      }
      return { data: { status: "RUNNING" }, error: null };
    });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    const polls = invoke.mock.calls.filter((c) => fnName(c) === "runway-poll");
    expect(polls).toHaveLength(61);
    expect(polls.at(-1)?.[1]).toEqual({ body: { jobId: "job-1", generationId: "gen-1", abandon: true } });
    expect(hook.result.current.error).toMatch(/stopped it\. Your credit has been refunded/);
    expect(creditRefreshes()).toBe(1);
  });

  it("if the video finishes just as the app gives up, the user still gets it", async () => {
    invoke.mockImplementation(async (name: string, opts: { body: { abandon?: boolean } }) => {
      if (name === "runway-generate") return { data: { jobId: "job-1" }, error: null };
      if (opts.body.abandon) return { data: { status: "SUCCEEDED", videoUrl: "https://x/late.mp4" }, error: null };
      return { data: { status: "RUNNING" }, error: null };
    });
    ensureFinalVideo.mockResolvedValue({ finalUrl: "https://x/final.mp4", renderError: null });
    const { hook, creditRefreshes } = setup();
    await runGenerate(hook);
    expect(hook.result.current.status).toBe("ready");
    expect(hook.result.current.result?.videoUrl).toBe("https://x/late.mp4");
    expect(creditRefreshes()).toBe(0);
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

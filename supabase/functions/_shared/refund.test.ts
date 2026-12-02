import { describe, expect, it, vi } from "vitest";
import { failAndRefund, type RefundClient } from "./refund.ts";

/** Fake client backed by one generation row; mimics the conditional UPDATE … RETURNING. */
function fakeClient(row: { id: string; user_id: string; status: string }, opts: { refundError?: boolean } = {}) {
  const refunds: string[] = [];
  const updates: Record<string, unknown>[] = [];
  const client: RefundClient = {
    from: () => ({
      update: (values) => ({
        eq: (_c1, id) => ({
          eq: (_c2, userId) => ({
            in: (_c3, statuses) => ({
              select: async () => {
                if (row.id === id && row.user_id === userId && statuses.includes(row.status)) {
                  Object.assign(row, values);
                  updates.push(values);
                  return { data: [{ id }], error: null };
                }
                return { data: [], error: null };
              },
            }),
          }),
        }),
      }),
    }),
    rpc: async (_fn, args) => {
      if (opts.refundError) return { error: { message: "boom" } };
      refunds.push(args._user_id);
      return { error: null };
    },
  };
  return { client, refunds, updates, row };
}

describe("failAndRefund", () => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});

  it("marks an in-progress generation failed and refunds once", async () => {
    const f = fakeClient({ id: "g1", user_id: "u1", status: "generating_video" });
    expect(await failAndRefund(f.client, { generationId: "g1", userId: "u1", reason: "runway_failed", jobId: "job" })).toBe(true);
    expect(f.row.status).toBe("failed");
    expect(f.updates[0]).toEqual({ status: "failed", runway_job_id: "job" });
    expect(f.refunds).toEqual(["u1"]);
  });

  it("is idempotent: a second call (retry, second poll) refunds nothing", async () => {
    const f = fakeClient({ id: "g1", user_id: "u1", status: "generating_video" });
    await failAndRefund(f.client, { generationId: "g1", userId: "u1", reason: "runway_failed" });
    expect(await failAndRefund(f.client, { generationId: "g1", userId: "u1", reason: "timed_out" })).toBe(false);
    expect(f.refunds).toHaveLength(1);
  });

  it("concurrent calls refund at most once", async () => {
    const f = fakeClient({ id: "g1", user_id: "u1", status: "generating_video" });
    const results = await Promise.all([1, 2, 3].map(() => failAndRefund(f.client, { generationId: "g1", userId: "u1", reason: "runway_failed" })));
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(f.refunds).toHaveLength(1);
  });

  it("never refunds a generation that already succeeded", async () => {
    const f = fakeClient({ id: "g1", user_id: "u1", status: "ready" });
    expect(await failAndRefund(f.client, { generationId: "g1", userId: "u1", reason: "timed_out" })).toBe(false);
    expect(f.row.status).toBe("ready");
    expect(f.refunds).toEqual([]);
  });

  it("never touches another user's generation", async () => {
    const f = fakeClient({ id: "g1", user_id: "owner", status: "generating_video" });
    expect(await failAndRefund(f.client, { generationId: "g1", userId: "attacker", reason: "timed_out" })).toBe(false);
    expect(f.row.status).toBe("generating_video");
    expect(f.refunds).toEqual([]);
  });

  it("reports false when the refund RPC fails (status already set, logged)", async () => {
    const f = fakeClient({ id: "g1", user_id: "u1", status: "pending" }, { refundError: true });
    expect(await failAndRefund(f.client, { generationId: "g1", userId: "u1", reason: "unexpected_error" })).toBe(false);
    expect(f.row.status).toBe("failed");
  });
});

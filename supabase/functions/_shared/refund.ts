// Idempotent "mark failed + refund the credit" for a generation.
// No Deno/URL imports, so Vitest can test it with a fake client.

/** Statuses in which the credit has been taken but no video was delivered yet. */
export const IN_PROGRESS_STATUSES = ["pending", "generating_video"] as const;

/** The small part of the Supabase client this needs (service-role client in production). */
export interface RefundClient {
  from(table: "generations"): {
    update(values: Record<string, unknown>): {
      eq(col: string, val: string): {
        eq(col: string, val: string): {
          in(col: string, vals: readonly string[]): {
            select(cols: string): PromiseLike<{ data: { id: string }[] | null; error: { message: string } | null }>;
          };
        };
      };
    };
  };
  rpc(fn: "refund_credit", args: { _user_id: string }): PromiseLike<{ error: { message: string } | null }>;
}

export type RefundReason = "runway_rejected" | "runway_failed" | "save_failed" | "timed_out" | "unexpected_error";

/**
 * Marks the caller's generation as failed and refunds one credit — but only if
 * the generation was still in progress. The status change is a single
 * conditional UPDATE, so concurrent or repeated calls refund at most once, and a
 * generation that already succeeded is never refunded.
 *
 * Returns true when a refund was made.
 */
export async function failAndRefund(
  admin: RefundClient,
  opts: { generationId: string; userId: string; reason: RefundReason; jobId?: string },
): Promise<boolean> {
  const update: Record<string, unknown> = { status: "failed" };
  if (opts.jobId) update.runway_job_id = opts.jobId;

  const { data, error } = await admin
    .from("generations")
    .update(update)
    .eq("id", opts.generationId)
    .eq("user_id", opts.userId)
    .in("status", IN_PROGRESS_STATUSES)
    .select("id");
  if (error) {
    console.error(JSON.stringify({ fn: "failAndRefund", code: "status_update_failed", reason: opts.reason }));
    return false;
  }
  if (!data || data.length === 0) return false; // already failed, ready, or not this user's: nothing to refund

  const { error: refundErr } = await admin.rpc("refund_credit", { _user_id: opts.userId });
  if (refundErr) {
    console.error(JSON.stringify({ fn: "failAndRefund", code: "refund_failed", reason: opts.reason }));
    return false;
  }
  console.log(JSON.stringify({ fn: "failAndRefund", code: "refunded", reason: opts.reason }));
  return true;
}

export const REFUNDED_MESSAGES: Record<RefundReason, string> = {
  runway_rejected: "Video generation failed. Your credit has been refunded — please try again with a different photo.",
  runway_failed: "Video generation failed. Your credit has been refunded — please try again with a different photo.",
  save_failed: "We generated your video but couldn't save it. Your credit has been refunded — please try again.",
  timed_out: "This took longer than expected, so we stopped it. Your credit has been refunded — please try again.",
  unexpected_error: "Something went wrong. Your credit has been refunded — please try again.",
};

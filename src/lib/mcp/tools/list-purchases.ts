import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_purchases",
  title: "List credit purchases",
  description: "List the signed-in user's past credit purchases, newest first, with package, credits added, amount and status.",
  inputSchema: {
    limit: z.number().int().min(1).max(50).optional().describe("How many purchases to return (1-50, default 10)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("purchases")
      .select("id, package_name, credits_added, amount_cents, currency, status, created_at")
      .order("created_at", { ascending: false })
      .limit(limit ?? 10);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const purchases = (data ?? []).map((row) => ({
      id: String(row.id),
      package_name: row.package_name ?? null,
      credits_added: row.credits_added ?? 0,
      amount_cents: row.amount_cents ?? null,
      currency: row.currency ?? null,
      status: row.status ?? null,
      created_at: row.created_at ?? null,
    }));
    const text = purchases.length === 0
      ? "No purchases yet."
      : purchases
          .map((p) => {
            const amount = p.amount_cents != null ? ` for ${(p.amount_cents / 100).toFixed(2)} ${(p.currency ?? "").toUpperCase()}` : "";
            return `${p.created_at}: ${p.package_name ?? "Credits"} — ${p.credits_added} credit(s)${amount} (${p.status ?? "unknown"})`;
          })
          .join("\n");
    return { content: [{ type: "text", text }], structuredContent: { purchases } };
  },
});

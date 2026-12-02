import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "get_credit_balance",
  title: "Get credit balance",
  description: "Show how many GifSpark credits the signed-in user has left, plus lifetime purchased and used totals.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (_args, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("user_credits")
      .select("credits, lifetime_purchased, lifetime_used")
      .eq("user_id", ctx.getUserId())
      .maybeSingle();
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const balance = {
      credits: data?.credits ?? 0,
      lifetime_purchased: data?.lifetime_purchased ?? 0,
      lifetime_used: data?.lifetime_used ?? 0,
    };
    return {
      content: [{ type: "text", text: `You have ${balance.credits} credit(s) left. Each animation uses 1 credit.` }],
      structuredContent: { balance },
    };
  },
});

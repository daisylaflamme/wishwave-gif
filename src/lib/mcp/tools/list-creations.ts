import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser } from "../supabase";

export default defineTool({
  name: "list_creations",
  title: "List my animations",
  description: "List the signed-in user's recent GifSpark animations, newest first, with status, motion style and video link.",
  inputSchema: {
    limit: z.number().int().min(1).max(50).optional().describe("How many animations to return (1-50, default 10)."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ limit }, ctx) => {
    if (!ctx.isAuthenticated()) return { content: [{ type: "text", text: "Not authenticated" }], isError: true };
    const supabase = supabaseForUser(ctx);
    const { data, error } = await supabase
      .from("generations")
      .select("id, recipient_name, motion_style, status, video_url, created_at")
      .order("created_at", { ascending: false })
      .limit(limit ?? 10);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const creations = (data ?? []).map((row) => ({
      id: String(row.id),
      message: row.recipient_name ?? null,
      motion_style: row.motion_style ?? null,
      status: row.status ?? null,
      video_url: row.video_url ?? null,
      created_at: row.created_at ?? null,
    }));
    const text = creations.length === 0
      ? "No animations yet."
      : creations.map((c) => `${c.created_at}: ${c.motion_style ?? "motion"} — ${c.status ?? "unknown"}${c.video_url ? ` (${c.video_url})` : ""}`).join("\n");
    return { content: [{ type: "text", text }], structuredContent: { creations } };
  },
});

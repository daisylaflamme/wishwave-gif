import { defineTool } from "@lovable.dev/mcp-js";
import { MOTION_STYLES, FRAME_STYLES, CUSTOM_MOTION_MAX } from "../../constants";

export default defineTool({
  name: "list_style_options",
  title: "List motion and frame options",
  description: "List the motion styles and frame vibes GifSpark offers when animating a photo.",
  inputSchema: {},
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: () => {
    const motions = MOTION_STYLES.map((m) => ({ id: m.id, label: m.label, description: m.description }));
    const frames = FRAME_STYLES.map((f) => ({ id: f.id, label: f.label, description: f.description }));
    const text = [
      "Motion styles:",
      ...motions.map((m) => `- ${m.label} (${m.id}): ${m.description}`),
      `Custom motion descriptions are limited to ${CUSTOM_MOTION_MAX} characters and subtle, realistic movement.`,
      "Frame vibes:",
      ...frames.map((f) => `- ${f.label} (${f.id}): ${f.description}`),
    ].join("\n");
    return { content: [{ type: "text", text }], structuredContent: { motions, frames } };
  },
});

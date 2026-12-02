import { useWebMCP } from "use-webmcp-tool";
import { MOTION_STYLES, FRAME_STYLES, validateCustomMotion } from "@/lib/constants";
import type { MotionStyle, FrameStyle } from "@/lib/constants";
import { runWebMCPTool } from "@/lib/webmcp-telemetry";

interface CreationAgentToolsProps {
  /** True while the creation form is editable (nothing is generating or showing a result). */
  editable: boolean;
  signedIn: boolean;
  creditsLoading: boolean;
  credits: number;
  hasPhoto: boolean;
  motionStyle: MotionStyle;
  customPrompt: string;
  frameStyle: FrameStyle;
  message: string;
  onMotionChange: (style: MotionStyle, customPrompt?: string) => void;
  onFrameChange: (style: FrameStyle) => void;
}

const MOTION_IDS = MOTION_STYLES.map((m) => m.id) as string[];
const FRAME_IDS = FRAME_STYLES.map((f) => f.id) as string[];

/**
 * Browser-agent tools for the creation screen. Renders nothing; tools exist
 * only while the creation screen is mounted.
 */
export function CreationAgentTools(props: CreationAgentToolsProps) {
  const { editable, onMotionChange, onFrameChange } = props;

  useWebMCP({
    name: "get_creation_setup",
    description:
      "Describe the animation currently being set up on this screen: chosen motion style, frame vibe, greeting message, whether a photo is uploaded, and the credit balance.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, untrustedContentHint: true },
    execute: () =>
      runWebMCPTool("get_creation_setup", () => {
        const motion = MOTION_STYLES.find((m) => m.id === props.motionStyle);
        const frame = FRAME_STYLES.find((f) => f.id === props.frameStyle);
        const credits = !props.signedIn
          ? "Not signed in."
          : props.creditsLoading
            ? "Credits are still loading."
            : `${props.credits} credit(s) left.`;
        return [
          `Motion: ${motion?.label ?? props.motionStyle}${props.motionStyle === "custom" ? ` — "${props.customPrompt}"` : ""}`,
          `Frame: ${frame?.label ?? props.frameStyle}`,
          `Message: ${props.message ? `"${props.message}"` : "none"}`,
          `Photo: ${props.hasPhoto ? "uploaded" : "not uploaded yet"}`,
          credits,
          editable ? "" : "A creation is in progress or finished; options can't be changed right now.",
        ]
          .filter(Boolean)
          .join("\n");
      }),
  });

  useWebMCP({
    name: "choose_motion_style",
    description:
      "Select the motion style for the animation. Use list values: wave, smile, dance, thumbs_up, celebrate, or custom (custom requires custom_prompt describing subtle, realistic motion, max 100 characters).",
    inputSchema: {
      type: "object",
      properties: {
        style: { type: "string", enum: MOTION_IDS, description: "Motion style id." },
        custom_prompt: {
          type: "string",
          description: "Only for style 'custom': a short description of subtle, realistic motion (max 100 characters).",
        },
      },
      required: ["style"],
      additionalProperties: false,
    },
    annotations: { untrustedContentHint: true },
    execute: (args: { style?: unknown; custom_prompt?: unknown }) =>
      runWebMCPTool("choose_motion_style", () => {
        if (!editable) throw new Error("A creation is in progress or finished; start a new one to change options.");
        const { style, custom_prompt } = args ?? {};
        if (typeof style !== "string" || !MOTION_IDS.includes(style)) {
          throw new Error(`Unknown motion style; expected one of ${MOTION_IDS.join(", ")}.`);
        }
        if (style === "custom") {
          if (typeof custom_prompt !== "string") throw new Error("custom_prompt is required when style is 'custom'.");
          const problem = validateCustomMotion(custom_prompt);
          if (problem) throw new Error(problem);
          onMotionChange("custom", custom_prompt);
          return `Motion set to Custom: "${custom_prompt}".`;
        }
        if (custom_prompt !== undefined) throw new Error("custom_prompt is only used when style is 'custom'.");
        onMotionChange(style as MotionStyle);
        const label = MOTION_STYLES.find((m) => m.id === style)?.label ?? style;
        return `Motion set to ${label}.`;
      }),
  });

  useWebMCP({
    name: "choose_frame_style",
    description: "Select the optional frame vibe drawn around the edges of the animation, or 'none' for no frame.",
    inputSchema: {
      type: "object",
      properties: {
        style: { type: "string", enum: FRAME_IDS, description: "Frame vibe id." },
      },
      required: ["style"],
      additionalProperties: false,
    },
    execute: (args: { style?: unknown }) =>
      runWebMCPTool("choose_frame_style", () => {
        if (!editable) throw new Error("A creation is in progress or finished; start a new one to change options.");
        const style = args?.style;
        if (typeof style !== "string" || !FRAME_IDS.includes(style)) {
          throw new Error(`Unknown frame vibe; expected one of ${FRAME_IDS.join(", ")}.`);
        }
        onFrameChange(style as FrameStyle);
        const label = FRAME_STYLES.find((f) => f.id === style)?.label ?? style;
        return `Frame set to ${label}.`;
      }),
  });

  return null;
}

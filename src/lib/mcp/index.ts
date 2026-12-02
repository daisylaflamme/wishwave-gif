import { auth, defineMcp } from "@lovable.dev/mcp-js";
import getCreditBalance from "./tools/get-credit-balance";
import listCreations from "./tools/list-creations";
import listPurchases from "./tools/list-purchases";
import listStyleOptions from "./tools/list-style-options";
import publicCloudConfig from "../../../public-cloud-config.json";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
// The public config file is the fallback when ignored .env files are absent.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] || publicCloudConfig.projectId || "project-ref-unset";

export default defineMcp({
  name: "happy-wave-studio",
  title: "Happy Wave Studio",
  version: "0.1.0",
  instructions:
    "Tools for GifSpark, which turns a portrait into a short animated photo. Read the signed-in user's credit balance, recent animations and credit purchases, and list the available motion styles and frame vibes. New animations are created in the GifSpark app.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
  }),
  tools: [getCreditBalance, listCreations, listPurchases, listStyleOptions],
});

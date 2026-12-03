import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { mcpPlugin } from "@lovable.dev/mcp-js/stacks/supabase/vite";
import publicCloudConfig from "./public-cloud-config.json";
import siteConfig from "./site.config.json";
import { seoPlugin } from "./vite-plugins/seo";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // The public site address: site.config.json, unless VITE_SITE_URL is set.
  const siteUrl = (env.VITE_SITE_URL || siteConfig.siteUrl).replace(/\/+$/, "");
  return {
  // These are public browser settings, not server credentials. Keep a
  // build fallback so removing ignored .env files cannot break publishing.
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(env.VITE_SUPABASE_URL || publicCloudConfig.url),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(env.VITE_SUPABASE_PUBLISHABLE_KEY || publicCloudConfig.publishableKey),
    "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify(env.VITE_SUPABASE_PROJECT_ID || publicCloudConfig.projectId),
    "import.meta.env.VITE_SITE_URL": JSON.stringify(siteUrl),
  },
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), mcpPlugin(), ...seoPlugin(siteUrl), mode === "development" && componentTagger()].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
    dedupe: ["react", "react-dom", "react/jsx-runtime", "react/jsx-dev-runtime", "@tanstack/react-query", "@tanstack/query-core"],
  },
  };
});

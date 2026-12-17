# GifSpark

GifSpark is an AI-powered greeting app that turns a single photo into a 5-second animated reaction (wave, smile, dance, and more), exported as an MP4 with music, or as a silent animated WebP or GIF — with an optional message overlay.

## Features

- Upload a photo (with in-browser cropping / repositioning) and pick a motion style
- AI animates the subject(s) using Runway `grok_imagine_1_5_lite` (default, 480p) or `gen4_turbo` (set the `RUNWAY_MODEL` secret)
- Optional short message, drawn identically into the MP4, WebP and GIF (one shared renderer)
- Background music: Cheerful ("Pinball Spring"), Chill ("Carefree") or none — both by Kevin MacLeod, CC BY 4.0 (see [LICENSES.md](LICENSES.md) and `/legal#music-credits`)
- Primary download is the **final MP4** (greeting + music, rendered on the server and cached per generation); **WebP** and **GIF** are silent alternatives
- Session-scoped "Recent Greetings" history
- Credits system with Stripe checkout, purchase history, and an in-app support chat
- Native iOS / Android builds via Capacitor (payments are hidden in native builds)

## Tech Stack

### Frontend
- **React 18** + **TypeScript 5** — UI framework
- **Vite 5** (with `@vitejs/plugin-react-swc`) — dev server and build tool
- **Tailwind CSS v3** — utility-first styling with semantic HSL design tokens (`src/index.css`, `tailwind.config.ts`), plus `tailwindcss-animate` and `@tailwindcss/typography`
- **shadcn/ui** + **Radix UI** primitives — accessible component library
- **lucide-react** — icon set
- **React Router** — client-side routing
- **TanStack Query** — server state and caching
- **React Hook Form** + **Zod** (`@hookform/resolvers`) — forms and validation
- **date-fns** — date formatting
- **sonner** + Radix Toast — notifications
- **next-themes** — theme handling
- **react-markdown** — markdown rendering (support chat)

### Media Pipeline
- **Runway grok_imagine_1_5_lite** (default, `auto_480p`) or **gen4_turbo** (`RUNWAY_MODEL=gen4_turbo`) — image-to-video model (5s); see `supabase/functions/runway-generate/model.ts`
- **HTML5 `<canvas>`** — frame capture from the generated video; `src/lib/greetingOverlay.ts` draws the greeting (also exported as a transparent PNG for the MP4)
- **`@jsquash/webp`** — animated WebP encoding (primary export)
- **modern-gif** — animated GIF encoding (secondary export)
- **Final MP4** — `render-worker/` (Node + ffmpeg on Google Cloud Run) overlays the greeting PNG, mixes a trimmed, faded music excerpt and writes the music credit into the MP4 metadata

### Backend (Lovable Cloud / Supabase)
- **Postgres** — `generations` table tracks each greeting (scoped per `user_id`) with Row Level Security
- **Storage** — `wishwave-uploads` (source photos, per-user folders) and `wishwave-generated` (rendered videos), both RLS-scoped
- **Edge Functions** (Deno):
  - `runway-generate` — kicks off a Runway video generation job
  - `runway-poll` — polls Runway for job completion
  - `video-proxy` — CORS-safe proxy for fetching generated videos in the browser
  - `render-final` — owner-only: returns the cached final MP4 or asks the render worker to make it (never uses a credit)
  - `create-checkout`, `get-stripe-price`, `payments-webhook` — Stripe credits checkout and webhook handling
  - `support-chat` — AI-powered support chat backed by the Lovable AI Gateway

### Authentication & Authorization
- **Lovable Cloud Auth** (`@lovable.dev/cloud-auth-js`) — managed OAuth broker for social sign-in
- **Google OAuth** — sole sign-in provider
- **Supabase Auth** (`@supabase/supabase-js`) — JWT session storage, `onAuthStateChange` listener, and `getUser()` token verification inside Edge Functions
- **React Context** — `AuthProvider` + `useAuth` hook expose session/user state app-wide
- **Guest-friendly gating** — home page is public; a `SignInDialog` prompts Google sign-in on the first authenticated action
- **Row Level Security (RLS)** — Postgres policies restrict `generations` rows and storage objects to the owning `user_id`
- **Edge Function authorization** — every call validates the caller's bearer token, verifies storage paths are scoped to `wishwave-uploads/<user_id>/`, and confirms `generationId` ownership before mutating

### Payments
- **Stripe** (`@stripe/stripe-js`, `@stripe/react-stripe-js`) — credit pack checkout, webhook-driven credit grants, and purchase history
- Payment surfaces are automatically hidden in Capacitor (native) builds

### Mobile (Capacitor 8)
- `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`
- Plugins: `@capacitor/app`, `@capacitor/browser`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/splash-screen`, `@capacitor/status-bar`

### Tooling & Testing
- **ESLint** (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`)
- **Vitest** + **@testing-library/react** + **jsdom** — unit tests
- **Playwright** — end-to-end tests
- **Bun** — package manager / lockfile
- **lovable-tagger** — dev-mode component tagging

## Project Structure

```
src/
  components/      UI components (ImageUpload, ResultView, GenerationHistory, PricingModal, support/, ui/, ...)
  hooks/           useGeneration, useAuth, useCredits, useSupportChat, ...
  lib/             createWebp, createGif, imageCrop, platform, stripe, sessionGenerations, uploadCache, constants
  pages/           Index (wizard), Auth, Legal, PaymentSuccess, NotFound
  integrations/    Auto-generated Supabase client and types (do not edit)
supabase/
  functions/       runway-generate, runway-poll, video-proxy, render-final, create-checkout, get-stripe-price, payments-webhook, support-chat
  migrations/      SQL migrations
render-worker/     ffmpeg service for the final MP4 (Cloud Run): tracks.json, audio/, deploy notes in its README
e2e/               Playwright tests (bun run test:e2e)
capacitor.config.ts  Native iOS / Android configuration
```

## Local Development

```sh
bun install
bun run dev
```

Run tests:

```sh
bun run test          # Vitest (app, render worker, render-final helpers)
bun run test:e2e      # Playwright e2e against a local Vite server, using installed Google Chrome
```

The e2e tests mock every backend (Supabase, Runway, the render worker, Stripe) and run at desktop width plus a 390 px phone width for the full create flow.

Accessibility (WCAG 2.2 AA): `e2e/a11y.spec.ts` runs axe (`@axe-core/playwright`) on every page and dialog and fails on any serious or critical violation. It also checks that each dialog can be opened from the keyboard, takes focus, closes with Escape and returns focus, and that touch targets are at least 24 px at a 390 px width. Full axe results are saved in `test-results/axe/`.

CI (`.github/workflows/ci.yml`) installs with `bun install --frozen-lockfile`, then runs lint, unit tests, build and the e2e tests on every push and pull request. No secrets are needed.

`bun.lock` is the only lockfile (Lovable keeps it up to date). Install with `bun install`, not npm.

## SEO

- **Site address:** `site.config.json` (`siteUrl`, currently `https://gifspark.app`); `VITE_SITE_URL` overrides it. Used for canonical URLs, Open Graph, structured data, the sitemap and the native app's web links (`src/lib/site.ts`).
- **Per-page titles and descriptions:** `src/lib/seo.ts` (`ROUTES`). Each page renders `<Seo page="…" />`. Home and Trust & Safety are indexable; sign-in, payment pages and 404 are `noindex`.
- **Generated at build** by `vite-plugins/seo.ts` (part of `vite build`, so Lovable's publishing needs nothing extra): `sitemap.xml`, `robots.txt`, `llms.txt`, and static HTML for `/` and `/legal` with their own head and a readable summary inside `#root` (replaced when the app starts). `scripts/check-seo-build.mjs` validates `dist/` in CI.
- **Share image:** `public/og-image.webp` (1200×630, ~65 KB), made by `node scripts/make-og-image.mjs` (needs Chrome and ffmpeg).
- **Crawlers:** Lovable pre-renders published pages for verified search, AI and social-preview bots on request; the static pages cover everything else.

## Design System

All colors are defined as HSL CSS variables in `src/index.css` and exposed through Tailwind in `tailwind.config.ts`. Components must use semantic tokens (e.g. `bg-primary`, `text-foreground`, `bg-gradient-soft`) instead of raw color classes.

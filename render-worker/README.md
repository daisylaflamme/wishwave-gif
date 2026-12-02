# GifSpark render worker

A small Cloud Run service that turns the raw Runway MP4 into the final MP4:

- burns in the greeting (a transparent PNG the app draws with `src/lib/greetingOverlay.ts`)
- mixes in a 5-second music excerpt (`tracks.json`, files in `audio/`)
- writes the CC BY 4.0 credit into the MP4 metadata (container `comment`, and the audio track's handler name). There's no credit when there's no music.

It's called **only** by the `render-final` Supabase Edge Function, which checks that the caller owns the generation and gives the worker short-lived signed Storage URLs. The worker never sees Supabase keys or user ids.

```
app ──(user JWT)──▶ render-final (Edge Function) ──(X-Render-Secret + signed URLs)──▶ worker (Cloud Run)
                         │                                                              │
                         └──── stores {uid}/{genId}.final.mp4 path in generations.audio_url ◀── PUT final MP4
```

## Safety and limits
- ffmpeg runs with an argument array (no shell). The filter graph only contains numbers and constants from `tracks.json`. User text never reaches ffmpeg.
- Only `https://<SUPABASE_URL>/storage/v1/...` URLs are accepted (SSRF guard).
- Limits: request body 16 KB, video 50 MB, overlay 2 MB (must be a PNG), output 30 MB. Timeouts: download 20 s, ffmpeg 45 s, upload 20 s.
- Logs are JSON lines with a request id, step, duration and error code only.

## Run locally

Needs `ffmpeg` and `ffprobe` on PATH (or set `FFMPEG_PATH` / `FFPROBE_PATH`).

```sh
# one-off render with the exact production arguments
node render-worker/cli.mjs --input in.mp4 --overlay greeting.png --style cheerful --output out.mp4

# HTTP server
RENDER_WORKER_SECRET=dev SUPABASE_URL=https://<ref>.supabase.co node render-worker/server.mjs
```

Unit tests run with the app's tests: `npm test`.

## Deploy to Cloud Run

You need a Google Cloud project with billing enabled. At GifSpark's volume this stays inside the free tier (about 180k vCPU-seconds, 360k GiB-seconds and 2M requests a month). Check current pricing at https://cloud.google.com/run/pricing.

```sh
gcloud auth login
gcloud config set project <PROJECT_ID>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

SECRET=$(openssl rand -hex 32)   # keep this; it also goes into Lovable Cloud

gcloud run deploy gifspark-render \
  --source render-worker \
  --region us-central1 \
  --allow-unauthenticated \
  --cpu 2 --memory 1Gi --concurrency 2 --timeout 90 --max-instances 3 \
  --set-env-vars SUPABASE_URL=https://<ref>.supabase.co,RENDER_WORKER_SECRET=$SECRET
```

`--allow-unauthenticated` only opens the network path: every `/render` call must carry the secret. `--max-instances 3` caps cost if something goes wrong. (Storing the secret in Secret Manager with `--set-secrets` works too; 6 secret versions are free.)

Then add these secrets to the Edge Functions (Lovable Cloud → Secrets):

| Name | Value |
|---|---|
| `RENDER_WORKER_URL` | the Cloud Run URL, e.g. `https://gifspark-render-xxxx-uc.a.run.app` |
| `RENDER_WORKER_SECRET` | the same `$SECRET` |

Smoke test: `curl https://<cloud-run-url>/health` should print `ok`. (Don't use `/healthz`: Cloud Run reserves it and returns Google's own 404.)

On a brand-new project the first deploy can fail with `PERMISSION_DENIED ... serviceusage.services.use` right after enabling the APIs. It's a propagation delay; retry after a few minutes.

## Changing music
Edit `tracks.json` (`startSec`, `gainDb`), then regenerate the app's preview clips (`public/audio/preview-*.mp3`, played by the Listen buttons) with `node render-worker/scripts/make-previews.mjs` (uses the same `musicFilter` as the final MP4), and redeploy. Cached final MP4s are not re-rendered automatically. To rebuild one, clear its `generations.audio_url` and delete `{uid}/{genId}.final.mp4`.

// GifSpark render worker: POST /render → downloads the raw video (+ greeting PNG)
// from signed Supabase Storage URLs, runs ffmpeg, uploads the final MP4 to a
// signed upload URL. Only the render-final Edge Function knows the secret.
//
// Env: RENDER_WORKER_SECRET, SUPABASE_URL, PORT (default 8080),
//      FFMPEG_PATH / FFPROBE_PATH (default "ffmpeg" / "ffprobe").

import { createServer } from "node:http";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { LIMITS, secretMatches, validateRenderRequest } from "./lib/validate.mjs";
import { renderFinal } from "./lib/render.mjs";

const PORT = Number(process.env.PORT || 8080);
const SECRET = process.env.RENDER_WORKER_SECRET || "";
const SUPABASE_URL = process.env.SUPABASE_URL || "";
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";

if (!SECRET || !SUPABASE_URL) {
  console.error(JSON.stringify({ level: "fatal", msg: "RENDER_WORKER_SECRET and SUPABASE_URL are required" }));
  process.exit(1);
}

/** Structured log line. Never pass user ids, messages, URLs or tokens here. */
const log = (fields) => console.log(JSON.stringify({ t: new Date().toISOString(), ...fields }));

class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

async function readJsonBody(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > LIMITS.bodyBytes) throw new HttpError(413, "body_too_large");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "bad_json");
  }
}

/** Stream a URL to disk, enforcing a size cap and a timeout. */
async function download(url, dest, maxBytes, code) {
  const res = await fetch(url, { signal: AbortSignal.timeout(LIMITS.downloadTimeoutMs), redirect: "error" });
  if (!res.ok || !res.body) throw new HttpError(502, `${code}_download_failed`);
  const declared = Number(res.headers.get("content-length") || 0);
  if (declared > maxBytes) throw new HttpError(413, `${code}_too_large`);
  let seen = 0;
  const limited = Readable.fromWeb(res.body).on("data", (c) => {
    seen += c.length;
    if (seen > maxBytes) limited.destroy(new HttpError(413, `${code}_too_large`));
  });
  await pipeline(limited, createWriteStream(dest));
}

async function handleRender(req, res, reqId) {
  if (!secretMatches(req.headers["x-render-secret"], SECRET)) throw new HttpError(401, "unauthorized");
  const body = await readJsonBody(req);
  const check = validateRenderRequest(body, SUPABASE_URL);
  if (!check.ok) throw new HttpError(400, check.error);
  const { sourceUrl, overlayUrl, uploadUrl, audioStyle } = check.value;

  const dir = await mkdtemp(join(tmpdir(), "render-"));
  const started = Date.now();
  try {
    const input = join(dir, "in.mp4");
    const overlay = overlayUrl ? join(dir, "overlay.png") : null;
    const output = join(dir, "out.mp4");

    await Promise.all([
      download(sourceUrl, input, LIMITS.videoBytes, "video"),
      overlay ? download(overlayUrl, overlay, LIMITS.overlayBytes, "overlay") : null,
    ]);
    if (overlay) {
      const sig = (await readFile(overlay)).subarray(0, 8);
      if (!sig.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
        throw new HttpError(400, "overlay_not_png");
      }
    }
    log({ reqId, step: "downloaded", ms: Date.now() - started });

    const { durationSec } = await renderFinal({ input, output, overlay, audioStyle, ffmpeg: FFMPEG, ffprobe: FFPROBE });
    const { size } = await stat(output);
    if (size > LIMITS.outputBytes) throw new HttpError(500, "output_too_large");
    log({ reqId, step: "rendered", ms: Date.now() - started, bytes: size, durationSec, audioStyle, overlay: !!overlay });

    const up = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "video/mp4", "x-upsert": "true", "cache-control": "max-age=3600" },
      body: await readFile(output),
      signal: AbortSignal.timeout(LIMITS.uploadTimeoutMs),
    });
    if (!up.ok) throw new HttpError(502, `upload_failed_${up.status}`);
    log({ reqId, step: "uploaded", ms: Date.now() - started });

    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, bytes: size, durationSec }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

createServer(async (req, res) => {
  const reqId = randomUUID().slice(0, 8);
  try {
    // Cloud Run's front end swallows /healthz (reserved path), so /health is the one to use.
    if (req.method === "GET" && (req.url === "/health" || req.url === "/healthz")) {
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("ok");
    }
    if (req.method === "POST" && req.url === "/render") return await handleRender(req, res, reqId);
    throw new HttpError(404, "not_found");
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    const code = err instanceof HttpError ? err.code : err?.code || "internal";
    log({ reqId, level: "error", code, status });
    if (!res.headersSent) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: code }));
    }
  }
}).listen(PORT, () => log({ msg: `render worker listening on ${PORT}` }));

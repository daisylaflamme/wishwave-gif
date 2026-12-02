// Regenerates the synthetic e2e video fixtures with Chrome's MediaRecorder (no ffmpeg needed).
// Usage: node e2e/fixtures/make-fixtures.mjs
//
// raw.mp4   stands in for the Runway output (silent).
// final.mp4 stands in for the server-rendered final MP4 (440 Hz tone, "FINAL" label).
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ channel: "chrome", args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage();
await page.setContent("<html><body></body></html>");

async function record({ label, audible, seconds }) {
  return page.evaluate(
    async ({ label, audible, seconds }) => {
      // Chrome only emits data here when an audio track is present, so the "raw" clip gets a
      // silent one (gain 0). Real Runway files have no audio stream; the tests don't rely on that.
      const mime = "video/mp4;codecs=avc1.42E01E,mp4a.40.2";
      if (!MediaRecorder.isTypeSupported(mime)) throw new Error("MP4 recording unsupported: " + mime);
      const c = Object.assign(document.createElement("canvas"), { width: 320, height: 320 });
      document.body.appendChild(c);
      const ctx = c.getContext("2d");
      const stream = c.captureStream(24);
      const ac = new AudioContext();
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.frequency.value = 440;
      gain.gain.value = audible ? 0.2 : 0;
      const dest = ac.createMediaStreamDestination();
      osc.connect(gain).connect(dest);
      osc.start();
      stream.addTrack(dest.stream.getAudioTracks()[0]);

      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 400_000 });
      const chunks = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
      const done = new Promise((r) => (rec.onstop = r));
      rec.start(250);
      const t0 = performance.now();
      await new Promise((resolve) => {
        const draw = () => {
          const t = (performance.now() - t0) / 1000;
          ctx.fillStyle = `hsl(${(t * 72) % 360} 60% 55%)`;
          ctx.fillRect(0, 0, 320, 320);
          ctx.fillStyle = "#fff";
          ctx.beginPath();
          ctx.arc(160 + Math.sin(t * 3) * 80, 140, 30, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = "bold 40px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(label, 160, 270);
          if (t < seconds) setTimeout(draw, 1000 / 24);
          else resolve();
        };
        draw();
      });
      rec.stop();
      await done;
      await ac.close();
      c.remove();
      const buf = new Uint8Array(await new Blob(chunks).arrayBuffer());
      let s = "";
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { label, audible, seconds },
  );
}

for (const spec of [
  { file: "raw.mp4", label: "RAW", audible: false, seconds: 2 },
  { file: "final.mp4", label: "FINAL", audible: true, seconds: 2 },
]) {
  const b64 = await record(spec);
  if (!b64) throw new Error("Empty recording for " + spec.file);
  fs.writeFileSync(path.join(dir, spec.file), Buffer.from(b64, "base64"));
  console.log(spec.file, fs.statSync(path.join(dir, spec.file)).size, "bytes");
}
await browser.close();

// portrait.png: a synthetic "photo" (shapes only, no faces) for the upload flow.
{
  const b = await chromium.launch({ channel: "chrome" });
  const p = await b.newPage();
  await p.setContent("<html><body></body></html>");
  const b64 = await p.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 600, height: 800 });
    const ctx = c.getContext("2d");
    const g = ctx.createLinearGradient(0, 0, 0, 800);
    g.addColorStop(0, "#8ec5fc");
    g.addColorStop(1, "#e0c3fc");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 600, 800);
    ctx.fillStyle = "#f4c7a1";
    ctx.beginPath();
    ctx.ellipse(300, 300, 110, 140, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3b6ea5";
    ctx.fillRect(150, 470, 300, 330);
    return c.toDataURL("image/png").split(",")[1];
  });
  fs.writeFileSync(path.join(dir, "portrait.png"), Buffer.from(b64, "base64"));
  console.log("portrait.png", fs.statSync(path.join(dir, "portrait.png")).size, "bytes");
  await b.close();
}

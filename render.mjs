
import { chromium } from "playwright";
import { createServer } from "node:http";
import {
  createReadStream,
  existsSync,
  mkdirSync,
  rmSync
} from "node:fs";
import { extname, resolve, normalize, sep } from "node:path";
import { spawn } from "node:child_process";

const ROOT = process.cwd();
const OUT = resolve(ROOT, "output");

const FPS = 12;
const DURATION = Number(process.env.DURATION || 60);
const TOTAL = Math.round(FPS * DURATION);

if (!Number.isFinite(DURATION) || DURATION <= 0 || DURATION > 60) {
  throw new Error("Duration must be between 0 and 60 seconds.");
}

const mime = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".json": "application/json",
  ".css": "text/css"
};

const server = createServer((req, res) => {
  const url = decodeURIComponent((req.url || "/").split("?")[0]);
  const relative = normalize(url).replace(/^([/\\])+/, "");
  const file = resolve(ROOT, relative || "scene.html");

  if (!file.startsWith(ROOT + sep) || !existsSync(file)) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  res.writeHead(200, {
    "Content-Type": mime[extname(file)] || "application/octet-stream"
  });

  createReadStream(file).pipe(res);
});

await new Promise(ok => server.listen(4173, "127.0.0.1", ok));

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader"
  ]
});

try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1
  });

  page.on("pageerror", err => console.error(err.message));

  await page.goto("http://127.0.0.1:4173/scene.html", {
    waitUntil: "networkidle"
  });

  await page.waitForFunction(
    () => typeof window.renderAt === "function",
    null,
    { timeout: 30000 }
  );

  for (let frame = 0; frame < TOTAL; frame++) {
    await page.evaluate(
      t => window.renderAt(t),
      frame / FPS
    );

    await page.locator("canvas").screenshot({
      path: resolve(
        OUT,
        `frame_${String(frame).padStart(5, "0")}.png`
      )
    });

    if ((frame + 1) % FPS === 0) {
      console.log(`Rendered ${frame + 1}/${TOTAL} frames`);
    }
  }

  await new Promise((ok, reject) => {
    const ffmpeg = spawn("ffmpeg", [
      "-y",
      "-framerate", String(FPS),
      "-i", resolve(OUT, "frame_%05d.png"),
      "-c:v", "libx264",
      "-preset", "medium",
      "-crf", "20",
      "-pix_fmt", "yuv420p",
      "-movflags", "+faststart",
      resolve(OUT, "preview.mp4")
    ], { stdio: "inherit" });

    ffmpeg.on("error", reject);
    ffmpeg.on("close", code => {
      if (code === 0) ok();
      else reject(new Error(`FFmpeg failed: ${code}`));
    });
  });

  console.log("SUCCESS: output/preview.mp4");
} finally {
  await browser.close();
  await new Promise(ok => server.close(ok));
}

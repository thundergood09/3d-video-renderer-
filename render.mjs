
import { chromium } from "playwright";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";
import http from "http";

const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 12;
const DURATION = 60;
const TOTAL = FPS * DURATION;

fs.mkdirSync("output", { recursive: true });
fs.mkdirSync("frames", { recursive: true });

const mime = {
  ".html": "text/html",
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".json": "application/json"
};

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(
    new URL(req.url, "http://localhost").pathname
  );

  const file = path.resolve(
    process.cwd(),
    "." + pathname
  );

  if (!file.startsWith(process.cwd())) {
    res.writeHead(403).end();
    return;
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end("Not found");
      return;
    }

    res.writeHead(200, {
      "Content-Type": mime[path.extname(file)] || "application/octet-stream"
    });
    res.end(data);
  });
});

await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));

const browser = await chromium.launch({ headless: true });

try {
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1
  });

  page.on("pageerror", error => console.error("PAGE ERROR:", error));

  await page.goto("http://127.0.0.1:4173/scene.html");
  await page.waitForFunction(
    () => typeof window.renderAt === "function",
    { timeout: 30000 }
  );

  for (let i = 0; i < TOTAL; i++) {
    await page.evaluate(t => window.renderAt(t), i / FPS);

    await page.screenshot({
      path: `frames/frame-${String(i).padStart(5, "0")}.png`
    });

    if (i % 60 === 0) {
      console.log(`Rendered ${i}/${TOTAL} frames`);
    }
  }
} finally {
  await browser.close();
  server.close();
}

execFileSync("ffmpeg", [
  "-y",
  "-framerate", String(FPS),
  "-i", "frames/frame-%05d.png",
  "-c:v", "libx264",
  "-pix_fmt", "yuv420p",
  "-movflags", "+faststart",
  "output/preview.mp4"
], { stdio: "inherit" });

console.log("VIDEO CREATED: output/preview.mp4");

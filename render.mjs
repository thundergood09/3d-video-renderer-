
import { chromium } from "playwright";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

const WIDTH = 720;
const HEIGHT = 1280;
const FPS = 12;
const DURATION = 60;
const TOTAL = FPS * DURATION;

fs.mkdirSync("output", { recursive: true });
fs.mkdirSync("frames", { recursive: true });

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({
  viewport: { width: WIDTH, height: HEIGHT },
  deviceScaleFactor: 1
});

await page.goto("file://" + path.resolve("scene.html"));
await page.waitForTimeout(3000);

for (let i = 0; i < TOTAL; i++) {
  await page.evaluate(t => window.renderAt(t), i / FPS);
  await page.screenshot({
    path: `frames/frame-${String(i).padStart(5, "0")}.png`
  });
}

await browser.close();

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

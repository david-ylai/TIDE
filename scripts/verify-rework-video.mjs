/* global process, console, document, URL */
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import { Buffer } from "node:buffer";
import path from "node:path";
import assert from "node:assert/strict";
const base = process.env.TIDEFRONT_URL ?? "http://127.0.0.1:4173/";
const relativeOutput = process.argv[2] ?? "artifacts/rework/step-1";
const videoFile = process.argv[3] ?? "B-continuous.webm";
const framePrefix = process.argv[3] ? path.parse(videoFile).name : "B";
const minimumDuration = Number(process.argv[4] ?? 10);
const output = path.resolve(relativeOutput);
const browser = await chromium.launch({
  headless: true,
  channel: process.platform === "win32" ? "msedge" : undefined,
});
try {
  const page = await browser.newPage();
  await page.goto(`${base}?trial=menu`);
  const result = await page.evaluate(
    async (videoURL) => {
      const video = document.createElement("video");
      video.muted = true;
      video.src = videoURL;
      await new Promise((resolve, reject) => {
        video.onloadedmetadata = resolve;
        video.onerror = reject;
      });
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d"),
        frames = [];
      for (const time of [1, video.duration * 0.3, video.duration * 0.65]) {
        await new Promise((resolve) => {
          video.onseeked = resolve;
          video.currentTime = time;
        });
        ctx.drawImage(video, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const colors = new Set();
        let hash = 2166136261;
        for (let i = 0; i < data.length; i += 400) {
          colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
          hash =
            Math.imul(
              hash ^ (data[i] + data[i + 1] * 256 + data[i + 2] * 65536),
              16777619,
            ) >>> 0;
        }
        frames.push({
          time,
          colors: colors.size,
          hash,
          png: canvas.toDataURL("image/png").split(",")[1],
        });
      }
      return {
        duration: video.duration,
        width: video.videoWidth,
        height: video.videoHeight,
        frames,
      };
    },
    new URL(`${relativeOutput.replaceAll("\\", "/")}/${videoFile}`, base).href,
  );
  assert.ok(result.duration > minimumDuration);
  assert.ok(result.frames.every((f) => f.colors > 12));
  assert.equal(new Set(result.frames.map((f) => f.hash)).size, 3);
  for (let i = 0; i < result.frames.length; i++) {
    await writeFile(
      path.join(output, `${framePrefix}-video-frame-${i + 1}.png`),
      Buffer.from(result.frames[i].png, "base64"),
    );
    delete result.frames[i].png;
  }
  await writeFile(
    path.join(
      output,
      process.argv[3]
        ? `${framePrefix}-verification.json`
        : "video-verification.json",
    ),
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}

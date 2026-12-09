import type { RunState } from "../model";
import { campaignMapPresentation as P } from "../data/map-presentation";

/** Original cartography, painted separately from the unchanged route graph. */
export function drawCampaignMap(
  canvas: HTMLCanvasElement,
  run: RunState,
): void {
  const width = Math.max(1, Math.round(canvas.getBoundingClientRect().width)),
    height = P.height;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const signature = `${width}:${dpr}:${run.route!.mapSeed}`;
  if (canvas.dataset.paint === signature) return;
  canvas.dataset.paint = signature;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#d6bf89";
  ctx.fillRect(0, 0, width, height);
  let seed = run.route!.mapSeed >>> 0;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 4000; i++) {
    ctx.fillStyle = i % 2 ? "#8c693513" : "#fff0b51c";
    ctx.fillRect(
      random() * width,
      random() * height,
      1 + random() * 3,
      1 + random() * 2,
    );
  }
  const sx = width / 600;
  const river = () => {
    ctx.beginPath();
    ctx.moveTo(360 * sx, -30);
    ctx.bezierCurveTo(150 * sx, 200, 570 * sx, 350, 385 * sx, 550);
    ctx.bezierCurveTo(180 * sx, 760, 425 * sx, 820, 330 * sx, 1000);
    ctx.bezierCurveTo(180 * sx, 1170, 500 * sx, 1250, 390 * sx, 1450);
  };
  river();
  ctx.strokeStyle = "#9b865855";
  ctx.lineWidth = 28;
  ctx.stroke();
  river();
  ctx.strokeStyle = "#8eaaaa";
  ctx.lineWidth = 18;
  ctx.stroke();
  river();
  ctx.strokeStyle = "#d1d4ba";
  ctx.lineWidth = 2;
  ctx.stroke();
  const detail = Math.min(1.25, Math.max(0.7, width / 950));
  for (let region = 0; region < 3; region++) {
    for (let i = 0; i < 24; i++) {
      const x = (30 + random() * 540) * sx,
        y = region * 450 + 35 + random() * 390;
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(detail, detail);
      if (i % 3 === 0) {
        const size = 20 + random() * 24;
        ctx.fillStyle = "#b29861";
        ctx.strokeStyle = "#826738";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(-size, 16);
        ctx.lineTo(-5, -size);
        ctx.lineTo(size, 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#e5d3a1";
        ctx.beginPath();
        ctx.moveTo(-5, -size);
        ctx.lineTo(-13, -5);
        ctx.lineTo(-3, -10);
        ctx.lineTo(5, -4);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(-3, -10);
        ctx.lineTo(8, 15);
        ctx.stroke();
      } else {
        ctx.strokeStyle = "#74805a";
        ctx.fillStyle = "#9aa16b88";
        ctx.lineWidth = 1;
        for (let tree = 0; tree < 5; tree++) {
          const tx = (tree % 3) * 12 - 12,
            ty = Math.floor(tree / 3) * 15;
          ctx.beginPath();
          ctx.moveTo(tx, ty - 13);
          ctx.lineTo(tx - 7, ty + 2);
          ctx.lineTo(tx + 7, ty + 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(tx, ty + 2);
          ctx.lineTo(tx, ty + 7);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }
  ctx.strokeStyle = "#8e744533";
  ctx.lineWidth = 1;
  for (let y = 50; y < height; y += 110) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(width - 12, y + 12);
    ctx.stroke();
  }
  ctx.strokeStyle = "#7a592e77";
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 10, width - 20, height - 20);
  ctx.strokeStyle = "#f6e3ad88";
  ctx.lineWidth = 1;
  ctx.strokeRect(15, 15, width - 30, height - 30);
}

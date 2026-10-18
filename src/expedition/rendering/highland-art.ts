import type { HighlandDefinition } from "../data/highlands";
export function drawHighlandArt(
  ctx: CanvasRenderingContext2D,
  h: HighlandDefinition,
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.strokeStyle = "#c3b783";
  ctx.lineWidth = 52;
  ctx.lineJoin = "round";
  for (const [i, r] of h.ramps.entries()) {
    const side =
      i % 2 === 0 ? h.platform.x - 85 : h.platform.x + h.platform.width + 85;
    ctx.beginPath();
    ctx.moveTo(side, 950);
    ctx.lineTo(side, r.entry.y);
    ctx.lineTo(r.entry.x, r.entry.y);
    ctx.stroke();
  }
  const p = h.platform;
  ctx.fillStyle = "#263b3799";
  ctx.fillRect(p.x - 30, p.y + 28, p.width + 60, p.height + 34);
  ctx.fillStyle = "#899f77";
  ctx.fillRect(p.x, p.y, p.width, p.height);
  ctx.globalAlpha = 0.18;
  for (let y = p.y + 5; y < p.y + p.height - 5; y += 11)
    for (let x = p.x + 5; x < p.x + p.width - 5; x += 13) {
      const seed = (x * 17 + y * 23) % 19;
      ctx.fillStyle = seed % 3 ? "#b8c69b" : "#496947";
      ctx.fillRect(x + (seed % 5), y + (seed % 3), 3, 2);
    }
  ctx.globalAlpha = 1;
  for (const wall of h.walls) {
    ctx.fillStyle = "#4e5553";
    ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
    ctx.fillStyle = "#8d9881";
    ctx.fillRect(wall.x, wall.y, wall.width, 5);
    ctx.fillStyle = "#39463e";
    ctx.fillRect(wall.x, wall.y + wall.height - 5, wall.width, 5);
    ctx.globalAlpha = 0.28;
    for (let x = wall.x + 3; x < wall.x + wall.width; x += 17) {
      ctx.fillStyle = x % 2 ? "#bbc19a" : "#283f35";
      ctx.beginPath();
      ctx.moveTo(x, wall.y + 4);
      ctx.lineTo(
        Math.min(x + 14, wall.x + wall.width),
        wall.y + wall.height - 3,
      );
      ctx.lineTo(x, wall.y + wall.height - 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const r of h.ramps) {
    ctx.fillStyle = "#c4b18a";
    ctx.fillRect(r.x, r.y, r.width, r.height);
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = i % 2 ? "#b8a37c" : "#e1cc9a";
      ctx.fillRect(r.x, r.y + (i * r.height) / 7, r.width, 5);
    }
    ctx.fillStyle = "#f6eecb";
    ctx.beginPath();
    ctx.moveTo(r.entry.x, r.y + 20);
    ctx.lineTo(r.entry.x - 10, r.y + 5);
    ctx.lineTo(r.entry.x + 10, r.y + 5);
    ctx.fill();
    ctx.font = "bold 17px system-ui";
    ctx.textAlign = "center";
    ctx.fillStyle = "#263f39";
    ctx.fillText("後坡入口", r.entry.x, r.y - 14);
  }
  for (const g of h.guardCenters) {
    ctx.strokeStyle = "#d2d8ae";
    ctx.setLineDash([6, 7]);
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(g.x, g.y + 33, 42, 44, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.fillStyle = "#ab5952";
    ctx.fillRect(g.x - 46, g.y - 35, 3, 24);
    ctx.fillRect(g.x - 43, g.y - 35, 18, 12);
  }
  ctx.restore();
}

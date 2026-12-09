import type { SoldierVisualView } from "../model";

const colors = [
  ["#66b9ba", "#a1bfd9", "#d9be65"],
  ["#d47e68", "#bc8298", "#cda06d"],
];
/** One small identification pennant per regiment, in addition to every real body. */
export function regimentStandards(
  units: readonly SoldierVisualView[],
): SoldierVisualView[] {
  const groups = new Map<string, SoldierVisualView>();
  for (const unit of units) {
    if (!unit.regimentId || unit.hp <= 0 || unit.hero) continue;
    const key = `${unit.team}:${unit.regimentId}`,
      old = groups.get(key);
    if (!old || unit.leader) groups.set(key, unit);
  }
  return [...groups.values()];
}
export function drawRegimentStandards(
  ctx: CanvasRenderingContext2D,
  units: readonly SoldierVisualView[],
): void {
  ctx.save();
  for (const unit of regimentStandards(units)) {
    const hash = [...unit.regimentId!].reduce(
      (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
      0,
    );
    const x = unit.x - 13,
      y = unit.y - 27;
    ctx.strokeStyle = "#263b2be6";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y - 2);
    ctx.lineTo(x, y + 15);
    ctx.stroke();
    ctx.fillStyle = colors[unit.team][hash % 3];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 10, y);
    ctx.lineTo(x + 7, y + 5);
    ctx.lineTo(x + 10, y + 9);
    ctx.lineTo(x, y + 9);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#f4e2a1";
    for (let i = 0; i < (hash % 3) + 1; i++)
      ctx.fillRect(x + 2 + i * 2, y + 3, 1, 3);
  }
  ctx.restore();
}

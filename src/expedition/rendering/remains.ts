import { expeditionBalance as B } from "../data/balance";
import { presentationRules as P } from "../data/presentation";
import type { SoldierVisualView } from "../model";

export function selectRemains(
  units: readonly SoldierVisualView[],
  time: number,
) {
  const dead = units
    .filter((u) => u.hp <= 0 && u.deathAt >= 0)
    .sort((a, b) => b.deathAt - a.deathAt || b.id - a.id);
  return {
    corpses: dead
      .filter((u) => time - u.deathAt < B.corpseSeconds)
      .slice(0, P.corpseLimit),
    graves: dead.filter((u) => u.team === 0 && !u.hero).slice(0, P.graveLimit),
  };
}
export function drawGraves(
  ctx: CanvasRenderingContext2D,
  graves: readonly SoldierVisualView[],
  time: number,
): void {
  for (const [index, unit] of graves.entries()) {
    const landing = Math.min(1, (time - unit.deathAt) / P.fallSeconds);
    ctx.globalAlpha = landing * Math.max(0.22, 0.6 - index * 0.009);
    const x = unit.x + ((unit.id % 3) - 1) * 3;
    const y = unit.y + 7 - (1 - landing) * 5;
    ctx.fillStyle = "#edf3e7";
    ctx.fillRect(x - 1, y - 7, 2, 9);
    ctx.fillRect(x - 4, y - 5, 8, 2);
  }
  ctx.globalAlpha = 1;
}

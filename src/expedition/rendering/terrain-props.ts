import {
  sceneryTeams,
  type SceneryProp,
  type TerrainPalette,
} from "../data/terrain-visuals";

/** Painted below units; scenery never enters collision or target stores. */
export function drawSceneryProp(
  ctx: CanvasRenderingContext2D,
  prop: SceneryProp,
  p: TerrainPalette,
): void {
  const scale = prop.scale ?? 1;
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    color: string,
  ) => {
    ctx.fillStyle = color;
    ctx.fillRect(
      Math.round((prop.x + x * scale) / 2) * 2,
      Math.round((prop.y + y * scale) / 2) * 2,
      Math.max(2, Math.round((width * scale) / 2) * 2),
      Math.max(2, Math.round((height * scale) / 2) * 2),
    );
  };
  const team = sceneryTeams[prop.team ?? "friendly"];
  ctx.save();
  ctx.globalAlpha = prop.alpha ?? 1;
  rect(-18, -2, 36, 6, p.ground[0]);
  switch (prop.kind) {
    case "tree":
      rect(-4, -24, 10, 26, p.wood[0]);
      rect(-2, -20, 4, 20, p.wood[1]);
      rect(-12, -28, 24, 8, p.foliage[0]);
      rect(-26, -52, 52, 24, p.foliage[0]);
      rect(-20, -62, 40, 42, p.foliage[0]);
      rect(-12, -70, 24, 52, p.foliage[0]);
      rect(-22, -50, 42, 18, p.foliage[1]);
      rect(-16, -60, 32, 28, p.foliage[1]);
      rect(-8, -66, 16, 24, p.foliage[2]);
      rect(-18, -52, 12, 6, p.foliage[2]);
      rect(4, -38, 14, 6, p.foliage[2]);
      rect(-10, -58, 8, 2, p.ground[3]);
      rect(12, -46, 6, 2, p.ground[3]);
      break;
    case "bush":
      rect(-16, -12, 32, 12, p.foliage[0]);
      rect(-10, -20, 20, 18, p.foliage[1]);
      rect(-14, -10, 12, 6, p.foliage[1]);
      rect(-6, -18, 10, 6, p.foliage[2]);
      rect(6, -8, 6, 2, p.ground[3]);
      break;
    case "rocks":
      rect(-18, -16, 24, 16, p.stone[0]);
      rect(-14, -24, 16, 18, p.stone[1]);
      rect(-14, -24, 12, 4, p.stone[2]);
      rect(4, -10, 18, 12, p.stone[0]);
      rect(6, -14, 12, 12, p.stone[1]);
      rect(8, -14, 8, 2, p.stone[2]);
      rect(-24, 0, 8, 4, p.stone[1]);
      rect(14, 4, 8, 2, p.stone[2]);
      break;
    case "stump":
      rect(-14, -16, 28, 18, p.wood[0]);
      rect(-10, -18, 20, 8, p.wood[2]);
      rect(-6, -16, 12, 2, p.wood[0]);
      rect(-2, -14, 8, 2, p.wood[1]);
      rect(-8, -8, 4, 10, p.wood[1]);
      rect(8, -6, 8, 8, p.wood[0]);
      break;
    case "ruin":
      rect(-32, -6, 64, 10, p.stone[0]);
      rect(-30, -38, 18, 34, p.stone[0]);
      rect(16, -28, 14, 24, p.stone[0]);
      rect(-32, -42, 22, 6, p.stone[2]);
      rect(-28, -36, 12, 26, p.stone[1]);
      rect(18, -28, 10, 20, p.stone[1]);
      rect(-14, -34, 34, 8, p.stone[0]);
      rect(-12, -36, 24, 4, p.stone[2]);
      rect(-8, -26, 10, 6, p.stone[1]);
      rect(-30, -24, 16, 2, p.stone[0]);
      rect(18, -16, 12, 2, p.stone[0]);
      rect(-2, -6, 14, 8, p.stone[1]);
      rect(32, -4, 10, 6, p.stone[1]);
      rect(-32, -10, 14, 6, p.foliage[1]);
      rect(22, -4, 12, 4, p.foliage[1]);
      break;
    case "tent":
      rect(-32, -6, 64, 10, p.wood[0]);
      rect(-4, -44, 8, 6, team[1]);
      for (let row = 0; row < 8; row++) {
        const w = 12 + row * 6,
          y = -38 + row * 4;
        rect(-w / 2, y, w, 6, team[0]);
        rect(-w / 2, y, 4, 4, team[1]);
      }
      rect(-4, -28, 8, 28, p.wood[0]);
      rect(-10, -8, 20, 8, p.wood[0]);
      rect(-2, -32, 4, 14, team[2]);
      rect(-34, -2, 4, 8, p.wood[1]);
      rect(30, -2, 4, 8, p.wood[1]);
      break;
    case "supplies":
      rect(-22, -16, 22, 18, p.wood[0]);
      rect(-20, -14, 18, 14, p.wood[1]);
      rect(-20, -14, 18, 2, p.wood[2]);
      rect(-14, -14, 4, 14, p.wood[0]);
      rect(4, -20, 16, 22, p.wood[0]);
      rect(6, -18, 12, 18, p.wood[1]);
      rect(4, -16, 16, 2, p.stone[1]);
      rect(4, -4, 16, 2, p.stone[1]);
      rect(8, -22, 8, 4, p.wood[2]);
      break;
    case "banner":
      rect(-2, -56, 4, 58, p.wood[0]);
      rect(-2, -54, 2, 54, p.wood[2]);
      rect(2, -52, 26, 20, team[0]);
      rect(2, -52, 26, 4, team[1]);
      rect(2, -32, 20, 4, team[0]);
      rect(10, -48, 4, 12, team[2]);
      rect(6, -44, 12, 4, team[2]);
      break;
    case "reeds":
      for (let i = 0; i < 5; i++) {
        const x = -12 + i * 6,
          h = 12 + (i % 3) * 6;
        rect(x, -h, 2, h, p.foliage[0]);
        rect(x + 2, -h + 4, 2, h - 4, p.foliage[2]);
        if (i % 2 === 0) rect(x - 2, -h - 4, 4, 8, p.wood[1]);
      }
      break;
  }
  ctx.restore();
}

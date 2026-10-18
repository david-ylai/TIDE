import { expeditionBalance as B } from "../data/balance";
import { terrainVisuals } from "../data/terrain-visuals";
import type { TerrainKind } from "../model";
import { createTerrainScene } from "./terrain-scene";
import { drawSceneryProp } from "./terrain-props";
import { battlefields, type BattlefieldGeometry } from "../data/battlefields";
import { highlands, type HighlandId } from "../data/highlands";
import { drawHighlandArt } from "./highland-art";

export function createTerrainArt(
  kind: TerrainKind,
  world: BattlefieldGeometry = battlefields.legacy,
  highlandId?: HighlandId,
): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = world.width;
  canvas.height = world.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Terrain canvas unavailable");
  ctx.imageSmoothingEnabled = false;
  const scene = createTerrainScene(highlandId ? "plains" : kind);
  ctx.save();
  ctx.scale(world.width / B.width, world.height / B.height);
  for (const rect of scene.rects) {
    ctx.globalAlpha = rect.alpha;
    ctx.fillStyle = rect.color;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  }
  ctx.globalAlpha = 1;
  for (const prop of scene.props)
    drawSceneryProp(ctx, prop, terrainVisuals[kind].palette);
  ctx.globalAlpha = 1;
  ctx.restore();
  if (highlandId) drawHighlandArt(ctx, highlands[highlandId]);
  return canvas;
}

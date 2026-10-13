import { expeditionBalance as B } from "../data/balance";
import { terrainVisuals } from "../data/terrain-visuals";
import type { TerrainKind } from "../model";
import { createTerrainScene } from "./terrain-scene";
import { drawSceneryProp } from "./terrain-props";

export function createTerrainArt(kind: TerrainKind): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = B.width;
  canvas.height = B.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Terrain canvas unavailable");
  ctx.imageSmoothingEnabled = false;
  const scene = createTerrainScene(kind);
  for (const rect of scene.rects) {
    ctx.globalAlpha = rect.alpha;
    ctx.fillStyle = rect.color;
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  }
  ctx.globalAlpha = 1;
  for (const prop of scene.props)
    drawSceneryProp(ctx, prop, terrainVisuals[kind].palette);
  ctx.globalAlpha = 1;
  return canvas;
}

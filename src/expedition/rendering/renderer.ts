import { expeditionBalance as B } from "../data/balance";
import type { BattleView } from "../model";
import type { UnitLod } from "../../rendering/unit-visual-definition";
import { UnitFrameCache } from "./unit-cache";
import { createTerrainArt } from "./terrain-art";
import { BattleEffects, type PresentationOptions } from "./battle-effects";
import { selectRemains, drawGraves } from "./remains";
import { battlefields } from "../data/battlefields";

export interface RenderAudit {
  liveSoldiers: number;
  drawnSoldiers: number;
  drawnHero: number;
  lod: UnitLod;
}
export function selectLod(count: number): UnitLod {
  return count > 1800 ? 3 : count > 1000 ? 2 : count > 450 ? 1 : 0;
}
export class BattleRenderer {
  readonly cache = new UnitFrameCache();
  private readonly terrainArt = new Map<string, HTMLCanvasElement>();
  private camera = { x: B.width / 2, y: B.height / 2, zoom: 1 };
  private cameraInitialized = false;
  private manualCamera = false;
  zoomCamera(factor: number): void {
    this.manualCamera = true;
    this.camera.zoom = Math.max(1, Math.min(3, this.camera.zoom * factor));
  }
  resetCamera(): void {
    this.manualCamera = false;
    this.cameraInitialized = false;
  }
  panCamera(dx: number, dy: number): void {
    const rect = this.canvas.getBoundingClientRect(),
      scale =
        Math.min(
          rect.width / this.canvas.width,
          rect.height / this.canvas.height,
        ) * this.camera.zoom;
    if (scale <= 0) return;
    this.manualCamera = true;
    const halfW = this.canvas.width / this.camera.zoom / 2,
      halfH = this.canvas.height / this.camera.zoom / 2;
    this.camera.x = Math.max(
      halfW,
      Math.min(this.canvas.width - halfW, this.camera.x - dx / scale),
    );
    this.camera.y = Math.max(
      halfH,
      Math.min(this.canvas.height - halfH, this.camera.y - dy / scale),
    );
  }
  audit: RenderAudit = {
    liveSoldiers: 0,
    drawnSoldiers: 0,
    drawnHero: 0,
    lod: 0,
  };
  private readonly context;
  constructor(
    readonly canvas: HTMLCanvasElement,
    private readonly effects = new BattleEffects(),
  ) {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Canvas unavailable");
    this.context = context;
    this.context.imageSmoothingEnabled = false;
    canvas.width = B.width;
    canvas.height = B.height;
  }
  render(
    battle: BattleView,
    preview = false,
    forcedLod?: UnitLod,
    options: PresentationOptions = {},
  ): void {
    const ctx = this.context,
      time = battle.time;
    const world = battle.setup.world ?? battlefields.legacy;
    if (
      this.canvas.width !== world.width ||
      this.canvas.height !== world.height
    ) {
      this.canvas.width = world.width;
      this.canvas.height = world.height;
      ctx.imageSmoothingEnabled = false;
      this.cameraInitialized = false;
    }
    const live = battle.store.units.filter((unit) => unit.hp > 0);
    if (live.length && !this.manualCamera) {
      const left = Math.min(...live.map((u) => u.x)),
        right = Math.max(...live.map((u) => u.x));
      const top = Math.min(...live.map((u) => u.y)),
        bottom = Math.max(...live.map((u) => u.y));
      const zoom = Math.max(
        1,
        Math.min(
          world.maxZoom,
          (world.width - 100) / (right - left + 100),
          (world.height - 100) / (bottom - top + 140),
        ),
      );
      const halfW = world.width / zoom / 2,
        halfH = world.height / zoom / 2;
      const x = Math.max(
        halfW,
        Math.min(world.width - halfW, (left + right) / 2),
      );
      const y = Math.max(
        halfH,
        Math.min(world.height - halfH, (top + bottom) / 2),
      );
      const follow = this.cameraInitialized ? 0.06 : 1;
      this.camera.x += (x - this.camera.x) * follow;
      this.camera.y += (y - this.camera.y) * follow;
      this.camera.zoom += (zoom - this.camera.zoom) * follow;
      this.cameraInitialized = true;
    }
    ctx.fillStyle = "#243e32";
    ctx.fillRect(0, 0, world.width, world.height);
    ctx.save();
    const shake = this.effects.update(battle, options);
    ctx.translate(shake.x, shake.y);
    ctx.translate(world.width / 2, world.height / 2);
    ctx.scale(this.camera.zoom, this.camera.zoom);
    ctx.translate(-this.camera.x, -this.camera.y);
    const terrainKey = `${battle.setup.terrain}:${battle.setup.highlandId ?? ""}:${world.width}:${world.height}`;
    const terrain =
      this.terrainArt.get(terrainKey) ??
      createTerrainArt(battle.setup.terrain, world, battle.setup.highlandId);
    this.terrainArt.set(terrainKey, terrain);
    ctx.drawImage(terrain, 0, 0, world.width, world.height);
    const count = battle.store.alive[0] + battle.store.alive[1],
      lod = forcedLod ?? selectLod(count);
    this.audit = { liveSoldiers: count, drawnSoldiers: 0, drawnHero: 0, lod };
    if (preview || time < 5) {
      ctx.globalAlpha = preview ? 1 : Math.max(0, 1 - time / 5);
      ctx.fillStyle = "#4d98e911";
      ctx.fillRect(
        28,
        world.frontY - 55,
        world.width - 56,
        world.height - world.frontY + 25,
      );
      ctx.strokeStyle = "#d2e8f099";
      ctx.setLineDash([14, 12]);
      ctx.beginPath();
      ctx.moveTo(50, world.height - 40);
      ctx.lineTo(world.width - 50, world.height - 40);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#244f61";
      ctx.font = "bold 18px system-ui";
      ctx.textAlign = "center";
      ctx.fillText("我方集結區", world.width / 2, world.height - 20);
      ctx.fillStyle = "#7d453b";
      ctx.fillText("敵軍方向", world.width / 2, 50);
      ctx.globalAlpha = 1;
    }
    const remains = selectRemains(battle.store.units, time);
    for (const unit of remains.corpses)
      this.cache.draw(ctx, unit, time, lod, battle.setup.hero);
    drawGraves(ctx, remains.graves, time);
    // No culling or population sampling: one draw call for every living soldier at every LOD.
    for (const unit of battle.store.units) {
      if (unit.hp <= 0) continue;
      this.cache.draw(ctx, unit, time, lod, battle.setup.hero);
      if (unit.hero) {
        this.audit.drawnHero++;
        ctx.strokeStyle = "#f0d991";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(unit.x, unit.y + 3, 12, 8, 0, 0, Math.PI * 2);
        ctx.stroke();
        if (options.feedback?.readyPulse && !options.reducedMotion) {
          ctx.strokeStyle = "#fff0aacc";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.ellipse(
            unit.x,
            unit.y + 3,
            16 + Math.sin(time * 8) * 2,
            11,
            0,
            0,
            Math.PI * 2,
          );
          ctx.stroke();
        }
      } else this.audit.drawnSoldiers++;
    }
    this.effects.drawImpacts(ctx, battle, options);
    this.effects.drawEvents(ctx, battle, options);
    ctx.globalAlpha = 1;
    ctx.restore();
    const flash = options.reducedMotion
      ? 0
      : Math.min(0.12, Math.max(0, options.feedback?.flashAlpha ?? 0));
    if (flash > 0) {
      ctx.globalAlpha = flash;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, world.width, world.height);
      ctx.globalAlpha = 1;
    }
    this.canvas.dataset.drawn = String(this.audit.drawnSoldiers);
    this.canvas.dataset.live = String(this.audit.liveSoldiers);
  }
}

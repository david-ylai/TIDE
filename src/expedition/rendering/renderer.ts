import { expeditionBalance as B } from "../data/balance";
import type { BattleView } from "../model";
import type { UnitLod } from "../../rendering/unit-visual-definition";
import { UnitFrameCache } from "./unit-cache";
import { createTerrainArt } from "./terrain-art";
import { BattleEffects, type PresentationOptions } from "./battle-effects";
import { selectRemains, drawGraves } from "./remains";
import { battlefields } from "../data/battlefields";
import { viewportFit, clampCamera } from "./viewport";
import { drawRegimentStandards } from "./regiment-standards";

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
  private renderScale = 1;
  private viewport: { width: number; height: number } = {
    width: B.width,
    height: B.height,
  };
  private world: { x: number; y: number } = { x: B.width, y: B.height };
  zoomCamera(factor: number): void {
    this.manualCamera = true;
    this.camera.zoom = Math.max(0.25, Math.min(4, this.camera.zoom * factor));
  }
  resetCamera(): void {
    this.manualCamera = false;
    this.cameraInitialized = false;
  }
  panCamera(dx: number, dy: number): void {
    const scale = this.renderScale;
    if (scale <= 0) return;
    this.manualCamera = true;
    Object.assign(
      this.camera,
      clampCamera(
        { x: this.camera.x - dx / scale, y: this.camera.y - dy / scale },
        this.viewport.width,
        this.viewport.height,
        scale,
        this.world,
      ),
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
    overlay?: (ctx: CanvasRenderingContext2D, pass: "ground" | "units") => void,
  ): void {
    const ctx = this.context,
      time = battle.time;
    const world = battle.setup.world ?? battlefields.legacy;
    const box = this.canvas.getBoundingClientRect();
    const width = Math.max(1, Math.round(box.width || world.width)),
      height = Math.max(1, Math.round(box.height || world.height));
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    this.viewport = { width, height };
    this.world = { x: world.width, y: world.height };
    const fit = viewportFit(width, height, this.world);
    if (
      this.canvas.width !== Math.round(width * dpr) ||
      this.canvas.height !== Math.round(height * dpr)
    ) {
      this.canvas.width = Math.round(width * dpr);
      this.canvas.height = Math.round(height * dpr);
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
        0.25,
        Math.min(
          world.maxZoom,
          Math.max(100, width - 80) / (right - left + 100) / fit,
          Math.max(100, height - 170) / (bottom - top + 140) / fit,
        ),
      );
      const { x, y } = clampCamera(
        { x: (left + right) / 2, y: (top + bottom) / 2 },
        width,
        height,
        fit * zoom,
        this.world,
      );
      const follow = this.cameraInitialized ? 0.06 : 1;
      this.camera.x += (x - this.camera.x) * follow;
      this.camera.y += (y - this.camera.y) * follow;
      this.camera.zoom += (zoom - this.camera.zoom) * follow;
      this.cameraInitialized = true;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#557147";
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    const shake = this.effects.update(battle, options);
    ctx.translate(shake.x, shake.y);
    this.renderScale = fit * this.camera.zoom;
    Object.assign(
      this.camera,
      clampCamera(this.camera, width, height, this.renderScale, this.world),
    );
    ctx.translate(width / 2, height / 2);
    ctx.scale(this.renderScale, this.renderScale);
    ctx.translate(-this.camera.x, -this.camera.y);
    // The Sandbox overlay supplies its own plateau, without campaign roads or garrison icons.
    const hill = battle.setup.highlandId;
    const localHill = hill && (overlay || hill === "single-front");
    const terrainKey = `${battle.setup.terrain}:${localHill ? "overlay" : hill ?? ""}:${world.width}:${world.height}`;
    const terrain =
      this.terrainArt.get(terrainKey) ??
      createTerrainArt(localHill ? "plains" : battle.setup.terrain, world,
        overlay || hill === "single-front" ? undefined : hill);
    this.terrainArt.set(terrainKey, terrain);
    ctx.drawImage(terrain, 0, 0, world.width, world.height);
    overlay?.(ctx, "ground");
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
      this.cache.draw(ctx, unit, time, lod, battle.setup.hero, options.attackTickSeconds);
    drawGraves(ctx, remains.graves, time);
    // No culling or population sampling: one draw call for every living soldier at every LOD.
    for (const unit of battle.store.units) {
      if (unit.hp <= 0) continue;
      this.cache.draw(ctx, unit, time, lod, battle.setup.hero, options.attackTickSeconds);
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
    drawRegimentStandards(ctx, battle.store.units);
    overlay?.(ctx, "units");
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
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = 1;
    }
    this.canvas.dataset.drawn = String(this.audit.drawnSoldiers);
    this.canvas.dataset.live = String(this.audit.liveSoldiers);
  }
}

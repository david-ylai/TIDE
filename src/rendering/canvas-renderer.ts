import type { Renderer, RendererPerformanceSnapshot, RenderFrame } from "./renderer";
import { selectLod, selectSoldierLod } from "./lod-controller";
import { unitVisuals } from "../data/unit-visuals";
import { ProceduralUnitRenderer } from "./procedural-unit-renderer";
import { SpriteAtlas } from "./sprite-atlas";
import { SpriteUnitRenderer } from "./sprite-unit-renderer";
import type { UnitLod } from "./unit-visual-definition";
import { HeroRenderer } from "./hero-renderer";
import type { RenderedTroopCounts } from "../debug/count-auditor";
import type { Side, StageData, TroopTypeId } from "../app/game-types";
import { SoldierState } from "../army/soldier-store";
import { CameraController, type CameraTransform } from "./camera-controller";
import { TerrainBackdropCache } from "./terrain-backdrop-cache";
import { PerformanceMonitor } from "./performance-monitor";
import { balance } from "../data/balance";
import { buildSlots } from "../army/soldier-layout";
import { formations } from "../data/formations";
import { attackTypeForTroopIndex } from "../data/attack-animations";
import { SoldierActionState, isAttackActionState } from "../animation/animation-types";
import type { AnimationLabMode, AnimationQuality } from "../animation/animation-types";
import { resolveUnitVisualState, usesActionTimeline } from "../animation/unit-animation-state";
import { BattleRemainsRenderer } from "./battle-remains-renderer";
import { MainMenuBackdropRenderer } from "./main-menu-backdrop-renderer";
import { BattleAtmosphereRenderer } from "./battle-atmosphere-renderer";

const TAU = Math.PI * 2;

export class CanvasRenderer implements Renderer {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private renderedSoldiers = 0;
  private renderedRemains = 0;
  private renderedHeroes = 0;
  private renderedByTroop: RenderedTroopCounts = {};
  private readonly spriteAtlas = new SpriteAtlas(unitVisuals);
  private readonly spriteUnitRenderer = new SpriteUnitRenderer(this.spriteAtlas);
  private readonly proceduralUnitRenderer = new ProceduralUnitRenderer();
  private readonly battleRemainsRenderer = new BattleRemainsRenderer();
  private readonly mainMenuBackdropRenderer = new MainMenuBackdropRenderer();
  private readonly battleAtmosphereRenderer = new BattleAtmosphereRenderer();
  private readonly heroRenderer = new HeroRenderer();
  private readonly camera = new CameraController();
  private readonly terrainCache = new TerrainBackdropCache();
  private readonly performance = new PerformanceMonitor();
  private atlasLoadingStarted = false;
  private currentLod: UnitLod = 0;
  private effectsEnabled = true;
  private simulationMs = 0;
  private lastRenderTime = now();
  private lastTransform: CameraTransform | null = null;
  private dragging = false;
  private pointerX = 0;
  private pointerY = 0;
  private activeFullAnimations = 0;
  private simplifiedAnimations = 0;
  private idleSoldiers = 0;
  private frontlineSoldiers = 0;
  private animationUpdateMs = 0;
  private memoryEstimateBytes = 0;
  private animationQuality: AnimationQuality = "medium";
  private animationLabMode: AnimationLabMode = "mixed";

  initialize(canvas: HTMLCanvasElement): void {
    if (this.canvas !== canvas) {
      this.unbindCanvas();
      this.canvas = canvas;
      this.bindCanvas();
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 初始化失敗。");
    this.ctx = ctx;
    if (!this.atlasLoadingStarted) {
      this.atlasLoadingStarted = true;
      void this.spriteAtlas.loadAll();
    }
    this.resize();
  }

  resize(): void {
    if (!this.canvas) return;
    const clientWidth = Number(this.canvas.clientWidth) || this.canvas.width || 1200;
    const clientHeight = Number(this.canvas.clientHeight) || this.canvas.height || 800;
    const width = Math.max(1, Math.round(clientWidth));
    const height = Math.max(1, Math.round(clientHeight));
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    this.canvas.style.imageRendering = "auto";
  }

  render(frame: RenderFrame): void {
    if (!this.canvas || !this.ctx) return;
    this.syncCanvasSize();
    const started = now();
    const dt = Math.min(0.05, Math.max(0, (started - this.lastRenderTime) / 1000));
    this.lastRenderTime = started;
    this.performance.frame();
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    this.renderedSoldiers = 0;
    this.renderedRemains = 0;
    this.renderedHeroes = 0;
    this.renderedByTroop = {};
    this.currentLod = 0;
    ctx.clearRect(0, 0, width, height);
    this.drawScreenBackdrop(ctx, width, height);
    if (frame.ui.currentScreen === "MAIN_MENU") {
      this.mainMenuBackdropRenderer.render(ctx, width, height, frame, dt);
      this.performance.rendered(now() - started);
      return;
    }
    const stage = frame.battle?.stage ?? frame.stage;
    if (!stage) {
      this.drawFallbackBackdrop(ctx, width, height);
      this.performance.rendered(now() - started);
      return;
    }
    const transform = this.camera.update(dt, frame.battle, frame.soldierStore, width, height, frame.ui);
    this.lastTransform = transform;
    ctx.save();
    this.applyCamera(ctx, transform);
    this.terrainCache.draw(ctx, stage);
    this.drawWorldGuides(ctx);
    if (frame.battle && frame.soldierStore) this.drawBattle(ctx, frame);
    else this.drawFormationPreview(ctx, frame, stage);
    ctx.restore();
    this.performance.rendered(now() - started);
  }

  destroy(): void {
    this.unbindCanvas();
    this.canvas = null;
    this.ctx = null;
    this.terrainCache.clear();
  }

  getRenderedSoldierCount(): number {
    return this.renderedSoldiers;
  }

  getRenderedRemainsCount(): number {
    return this.renderedRemains;
  }

  getRenderedTroopCounts(): RenderedTroopCounts {
    return { ...this.renderedByTroop };
  }

  getRenderedHeroCount(): number {
    return this.renderedHeroes;
  }

  getPerformanceSnapshot(): RendererPerformanceSnapshot {
    return {
      fps: finite(this.performance.fps),
      averageFps: finite(this.performance.averageFps),
      minFps: finite(this.performance.minFps),
      renderMs: finite(this.performance.renderMs),
      simulationMs: finite(this.simulationMs),
      renderedSoldiers: this.renderedSoldiers,
      lod: this.currentLod,
      projectiles: 0,
      effects: 0,
      effectsEnabled: this.effectsEnabled,
      activeFullAnimations: this.activeFullAnimations,
      simplifiedAnimations: this.simplifiedAnimations,
      idleSoldiers: this.idleSoldiers,
      frontlineSoldiers: this.frontlineSoldiers,
      animationUpdateMs: finite(this.animationUpdateMs),
      memoryEstimateBytes: this.memoryEstimateBytes,
      animationQuality: this.animationQuality,
      animationLabMode: this.animationLabMode
    };
  }

  getPerformanceSnapshotForBattle(frame: RenderFrame): RendererPerformanceSnapshot {
    return {
      ...this.getPerformanceSnapshot(),
      projectiles: frame.battle?.projectiles.length ?? 0,
      effects: frame.battle?.effects.length ?? 0
    };
  }

  setSimulationDuration(durationMs: number): void {
    this.simulationMs = Math.max(0, durationMs);
  }

  setEffectsEnabled(enabled: boolean): void {
    this.effectsEnabled = enabled;
  }

  resetPerformance(): void {
    this.performance.reset();
    this.simulationMs = 0;
  }

  resetCamera(): void {
    this.camera.reset();
  }

  private drawScreenBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    const gradient = safeLinearGradient(ctx, 0, 0, 0, height);
    if (gradient) {
      gradient.addColorStop(0, "#172126");
      gradient.addColorStop(0.55, "#0a1013");
      gradient.addColorStop(1, "#050809");
      ctx.fillStyle = gradient;
    } else ctx.fillStyle = "#0a1013";
    ctx.fillRect(0, 0, width, height);
  }

  private drawFallbackBackdrop(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    ctx.fillStyle = "rgba(221, 194, 116, 0.06)";
    for (let y = 80; y < height; y += 90) ctx.fillRect(0, y, width, 1);
  }

  private applyCamera(ctx: CanvasRenderingContext2D, transform: CameraTransform): void {
    ctx.translate(transform.viewportWidth / 2, transform.viewportHeight / 2);
    ctx.scale(transform.scale, transform.scale);
    ctx.translate(-transform.x, -transform.y);
  }

  private drawWorldGuides(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = "rgba(218, 228, 202, 0.1)";
    ctx.lineWidth = 2;
    ctx.setLineDash([18, 22]);
    ctx.beginPath();
    ctx.moveTo(balance.battleWidth / 2, 1420);
    ctx.lineTo(balance.battleWidth / 2, 160);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let y = 1160; y >= 360; y -= 260) {
      ctx.fillStyle = "rgba(239, 230, 187, 0.11)";
      ctx.beginPath();
      ctx.moveTo(600, y - 34);
      ctx.lineTo(576, y + 4);
      ctx.lineTo(592, y + 4);
      ctx.lineTo(592, y + 32);
      ctx.lineTo(608, y + 32);
      ctx.lineTo(608, y + 4);
      ctx.lineTo(624, y + 4);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawFormationPreview(ctx: CanvasRenderingContext2D, frame: RenderFrame, stage: StageData): void {
    if (frame.ui.currentScreen === "MAIN_MENU" || frame.ui.currentScreen === "HERO_SELECT") {
      this.drawDistantArmies(ctx, frame.ui.currentScreen === "HERO_SELECT");
      return;
    }
    const formation = formations.find(item => item.id === frame.ui.selectedFormationId) ?? formations[0];
    const total = frame.campaign.armyRoster.swordsman + frame.campaign.armyRoster.phalanx + frame.campaign.armyRoster.archer;
    const lod = selectLod(total, frame.ui.animationQuality);
    const troopRows: Array<{ troop: TroopTypeId; count: number; y: number; width: number }> = [
      { troop: "phalanx", count: frame.campaign.armyRoster.phalanx, y: stage.startingPositions.playerY - 150, width: 1 },
      { troop: "swordsman", count: frame.campaign.armyRoster.swordsman, y: stage.startingPositions.playerY - 25, width: 1 },
      { troop: "archer", count: frame.campaign.armyRoster.archer, y: stage.startingPositions.playerY + 125, width: formation.id === "protect" ? 0.72 : 1 }
    ];
    for (let troopIndex = 0; troopIndex < troopRows.length; troopIndex += 1) {
      const row = troopRows[troopIndex];
      const slots = buildSlots(
        row.count,
        balance.battleWidth * formation.widthMultiplier * row.width,
        row.troop === "phalanx" ? 15 : row.troop === "archer" ? 13 : 14,
        formation.depthSpacing,
        frame.campaign.campaignSeed + troopIndex * 97,
        formation.id as "standard" | "shieldwall" | "protect" | "wide"
      );
      for (let i = 0; i < slots.length; i += 1) {
        const slot = slots[i];
        const visual = unitVisuals[troopIndex];
        this.proceduralUnitRenderer.render(
          ctx,
          visual,
          600 + slot.x,
          row.y + slot.y,
          "player",
          "idle",
          lod,
          i / 13,
          { quality: frame.ui.animationQuality, attackVariant: i % 3 }
        );
      }
    }
  }

  private drawDistantArmies(ctx: CanvasRenderingContext2D, heroSelect: boolean): void {
    ctx.save();
    ctx.globalAlpha = heroSelect ? 0.34 : 0.48;
    for (let sideIndex = 0; sideIndex < 2; sideIndex += 1) {
      const side: Side = sideIndex === 0 ? "player" : "enemy";
      const baseY = side === "player" ? 1160 : 430;
      for (let i = 0; i < 120; i += 1) {
        const x = 260 + (i % 24) * 29;
        const y = baseY + Math.floor(i / 24) * 21 * (side === "player" ? 1 : -1);
        this.proceduralUnitRenderer.render(ctx, unitVisuals[i % 3], x, y, side, "idle", 2, i / 17, {
          quality: this.animationQuality,
          attackVariant: i % 3
        });
      }
    }
    ctx.restore();
  }

  private drawBattle(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
    const store = frame.soldierStore;
    if (!store) return;
    const battle = frame.battle;
    if (!battle) return;
    this.battleAtmosphereRenderer.renderUnderlay(ctx, battle, this.effectsEnabled);
    const lod = selectLod(store.getAliveCount(), battle.animationQuality);
    this.currentLod = lod;
    this.activeFullAnimations = 0;
    this.simplifiedAnimations = 0;
    this.idleSoldiers = 0;
    this.frontlineSoldiers = 0;
    this.animationQuality = battle.animationQuality;
    this.animationLabMode = battle.animationLabMode;
    const remainsLod = selectSoldierLod(lod, battle.animationQuality, false);
    for (let i = 0; i < store.createdCount; i += 1) {
      if (store.states[i] !== SoldierState.Dead) continue;
      const side = store.sideIds[i] === 0 ? "player" : "enemy";
      const visual = unitVisuals[store.troopTypeIds[i]] ?? unitVisuals[0];
      this.battleRemainsRenderer.render(
        ctx,
        visual,
        store.positionsX[i],
        store.positionsY[i],
        side,
        remainsLod,
        i
      );
      this.renderedRemains += 1;
    }
    for (let i = 0; i < store.createdCount; i += 1) {
      const dying = store.states[i] === SoldierState.Dying;
      if (!store.aliveFlags[i] && !dying) continue;
      const x = store.previousPositionsX[i] + (store.positionsX[i] - store.previousPositionsX[i]) * frame.interpolation;
      const y = store.previousPositionsY[i] + (store.positionsY[i] - store.previousPositionsY[i]) * frame.interpolation;
      const side = store.sideIds[i] === 0 ? "player" : "enemy";
      const visual = unitVisuals[store.troopTypeIds[i]] ?? unitVisuals[0];
      const moving = Math.abs(store.positionsX[i] - store.previousPositionsX[i]) + Math.abs(store.positionsY[i] - store.previousPositionsY[i]) > 0.02;
      const actionState = store.actionStates[i];
      const state = resolveUnitVisualState(actionState, moving, dying);
      const actionTimeline = usesActionTimeline(actionState);
      const animationPhase = actionTimeline ? store.animationPhases[i] : store.locomotionPhases[i];
      const spriteTime = actionTimeline
        ? animationPhase * Math.max(1, store.actionDurations[i]) / balance.simulationHz
        : battle.elapsedTime + store.phaseOffsets[i];
      const activeFrontlineAnimation = isAttackActionState(actionState) &&
        (Boolean(store.frontlineFlags[i]) || store.troopTypeIds[i] === 2);
      const soldierLod = selectSoldierLod(lod, battle.animationQuality, activeFrontlineAnimation);
      store.lodFlags[i] = soldierLod;
      if (store.frontlineFlags[i]) this.frontlineSoldiers += 1;
      if (isAttackActionState(actionState)) {
        if (soldierLod <= 1 && activeFrontlineAnimation) this.activeFullAnimations += 1;
        else this.simplifiedAnimations += 1;
      } else if (actionState === SoldierActionState.Idle || actionState === SoldierActionState.Ready) {
        this.idleSoldiers += 1;
      }
      if (!this.spriteUnitRenderer.render(ctx, visual, x, y, side, state, soldierLod, spriteTime, store.facingAngles[i])) {
        this.proceduralUnitRenderer.render(ctx, visual, x, y, side, state, soldierLod, animationPhase, {
          attackType: attackTypeForTroopIndex(store.troopTypeIds[i]),
          attackVariant: store.attackVariants[i],
          facingAngle: store.facingAngles[i],
          quality: battle.animationQuality
        });
      }
      if (dying) continue;
      this.renderedSoldiers += 1;
      const troopTypeId = troopIdFromIndex(store.troopTypeIds[i]);
      const key: `${Side}:${TroopTypeId}` = `${side}:${troopTypeId}`;
      this.renderedByTroop[key] = (this.renderedByTroop[key] ?? 0) + 1;
    }
    if (frame.battle?.hero?.alive) {
      this.heroRenderer.render(ctx, frame.battle.hero, frame.interpolation);
      this.renderedHeroes = 1;
    }
    battle.animationMetrics.activeFullAnimations = this.activeFullAnimations;
    battle.animationMetrics.simplifiedAnimations = this.simplifiedAnimations;
    battle.animationMetrics.idleSoldiers = this.idleSoldiers;
    battle.animationMetrics.frontlineSoldiers = this.frontlineSoldiers;
    this.animationUpdateMs = battle.animationMetrics.animationUpdateMs;
    this.memoryEstimateBytes = battle.animationMetrics.memoryEstimateBytes;
    if (this.effectsEnabled) this.drawProjectilesAndEffects(ctx, frame);
    this.battleAtmosphereRenderer.renderOverlay(ctx, battle);
  }

  private drawProjectilesAndEffects(ctx: CanvasRenderingContext2D, frame: RenderFrame): void {
    const battle = frame.battle;
    if (!battle) return;
    ctx.save();
    for (const projectile of battle.projectiles) {
      const progress = Math.min(1, projectile.age / Math.max(0.001, projectile.ttl));
      const x = projectile.x + (projectile.targetX - projectile.x) * progress;
      const y = projectile.y + (projectile.targetY - projectile.y) * progress -
        Math.sin(progress * Math.PI) * (projectile.arcHeight ?? 0);
      if (projectile.kind === "arcane") {
        ctx.fillStyle = "rgba(180, 125, 255, 0.92)";
        ctx.shadowColor = "#b77cff";
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(x, y, 5, 0, TAU);
        ctx.fill();
        ctx.shadowBlur = 0;
        continue;
      }
      const angle = Math.atan2(projectile.targetY - projectile.y, projectile.targetX - projectile.x);
      ctx.strokeStyle = projectile.side === "player" ? "#fff1ac" : "#ff9c8a";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(angle) * 13, y - Math.sin(angle) * 13);
      ctx.lineTo(x + Math.cos(angle) * 5, y + Math.sin(angle) * 5);
      ctx.stroke();
    }
    for (const effect of battle.effects) this.drawEffect(ctx, effect);
    ctx.restore();
  }

  private drawEffect(ctx: CanvasRenderingContext2D, effect: NonNullable<RenderFrame["battle"]>["effects"][number]): void {
    const progress = Math.min(1, effect.age / Math.max(0.001, effect.ttl));
    ctx.save();
    ctx.globalAlpha = 1 - progress;
    const radius = Math.max(8, (effect.radius ?? 24) * (0.35 + progress * 0.65));
    if (effect.kind === "shield-block") {
      ctx.strokeStyle = "#fff0a8";
      ctx.lineWidth = 2.4;
      for (let index = 0; index < 7; index += 1) {
        const angle = index * TAU / 7 + progress * 0.8;
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(angle) * 4, effect.y + Math.sin(angle) * 4);
        ctx.lineTo(effect.x + Math.cos(angle) * (10 + index % 3 * 3), effect.y + Math.sin(angle) * (10 + index % 3 * 3));
        ctx.stroke();
      }
    } else if (effect.kind === "death") {
      ctx.strokeStyle = effect.side === "player" ? "#a9d8ea" : "#ef9b88";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius, 0, TAU);
      ctx.stroke();
      for (let index = 0; index < 8; index += 1) {
        const angle = index * TAU / 8 + 0.3;
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(angle) * radius * 0.3, effect.y + Math.sin(angle) * radius * 0.3);
        ctx.lineTo(effect.x + Math.cos(angle) * radius, effect.y + Math.sin(angle) * radius);
        ctx.stroke();
      }
    } else if (effect.kind === "hit" || effect.kind === "hero-hit") {
      ctx.strokeStyle = "#fff8dc";
      ctx.lineWidth = effect.kind === "hero-hit" ? 3.2 : 2.2;
      ctx.beginPath();
      ctx.moveTo(effect.x - radius * 0.72, effect.y + radius * 0.55);
      ctx.lineTo(effect.x + radius * 0.72, effect.y - radius * 0.55);
      ctx.moveTo(effect.x - radius * 0.45, effect.y - radius * 0.5);
      ctx.lineTo(effect.x + radius * 0.45, effect.y + radius * 0.5);
      ctx.stroke();
    } else if (effect.kind === "arrow-rain") {
      ctx.strokeStyle = "#fff0a4";
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 24; i += 1) {
        const angle = (i * 2.399) % TAU;
        const distance = Math.sqrt((i + 1) / 24) * (effect.radius ?? 140);
        const x = effect.x + Math.cos(angle) * distance;
        const y = effect.y + Math.sin(angle) * distance;
        ctx.beginPath();
        ctx.moveTo(x - 12, y - 38 + progress * 44);
        ctx.lineTo(x + 2, y - 8 + progress * 44);
        ctx.stroke();
      }
    } else if (effect.kind === "arcane-burst") {
      ctx.strokeStyle = "#c89cff";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius, 0, TAU);
      ctx.stroke();
      ctx.lineWidth = 2;
      for (let i = 0; i < 8; i += 1) {
        const angle = i * TAU / 8 + progress;
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(angle) * radius * 0.45, effect.y + Math.sin(angle) * radius * 0.45);
        ctx.lineTo(effect.x + Math.cos(angle) * radius, effect.y + Math.sin(angle) * radius);
        ctx.stroke();
      }
    } else if (effect.kind === "warrior-rally") {
      ctx.strokeStyle = "#ffe493";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = "rgba(255, 219, 120, 0.12)";
      ctx.fill();
    } else if (effect.kind === "rout") {
      ctx.strokeStyle = effect.side === "player" ? "#8dd9ff" : "#ff8377";
      ctx.lineWidth = 4;
      for (let i = 0; i < 7; i += 1) {
        const x = effect.x + (i - 3) * 34;
        ctx.beginPath();
        ctx.moveTo(x, effect.y + 34);
        ctx.quadraticCurveTo(x + 14, effect.y - 10, x - 8, effect.y - 64 - progress * 30);
        ctx.stroke();
      }
    } else {
      ctx.strokeStyle = effect.kind === "hero-skill" ? "#d7b8ff" : "#fff";
      ctx.lineWidth = effect.kind === "hero-skill" ? 4 : 2;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, radius, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();
  }

  private syncCanvasSize(): void {
    if (!this.canvas) return;
    const clientWidth = Number(this.canvas.clientWidth);
    const clientHeight = Number(this.canvas.clientHeight);
    if (clientWidth > 0 && clientHeight > 0 &&
      (Math.abs(this.canvas.width - clientWidth) > 1 || Math.abs(this.canvas.height - clientHeight) > 1)) this.resize();
  }

  private bindCanvas(): void {
    const canvas = this.canvas;
    if (!canvas || typeof canvas.addEventListener !== "function") return;
    canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    canvas.addEventListener("pointerdown", this.handlePointerDown);
    canvas.addEventListener("pointermove", this.handlePointerMove);
    canvas.addEventListener("pointerup", this.handlePointerUp);
    canvas.addEventListener("pointercancel", this.handlePointerUp);
  }

  private unbindCanvas(): void {
    const canvas = this.canvas;
    if (!canvas || typeof canvas.removeEventListener !== "function") return;
    canvas.removeEventListener("wheel", this.handleWheel);
    canvas.removeEventListener("pointerdown", this.handlePointerDown);
    canvas.removeEventListener("pointermove", this.handlePointerMove);
    canvas.removeEventListener("pointerup", this.handlePointerUp);
    canvas.removeEventListener("pointercancel", this.handlePointerUp);
  }

  private readonly handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    this.camera.zoomBy(event.deltaY);
  };

  private readonly handlePointerDown = (event: PointerEvent): void => {
    this.dragging = true;
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.canvas?.setPointerCapture?.(event.pointerId);
  };

  private readonly handlePointerMove = (event: PointerEvent): void => {
    if (!this.dragging || !this.lastTransform) return;
    const dx = event.clientX - this.pointerX;
    const dy = event.clientY - this.pointerY;
    this.pointerX = event.clientX;
    this.pointerY = event.clientY;
    this.camera.panBy(dx, dy, this.lastTransform);
  };

  private readonly handlePointerUp = (event: PointerEvent): void => {
    this.dragging = false;
    this.canvas?.releasePointerCapture?.(event.pointerId);
  };
}

function troopIdFromIndex(index: number): TroopTypeId {
  if (index === 1) return "phalanx";
  if (index === 2) return "archer";
  return "swordsman";
}

function safeLinearGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): CanvasGradient | null {
  const gradient = ctx.createLinearGradient?.(x0, y0, x1, y1);
  return gradient && typeof gradient.addColorStop === "function" ? gradient : null;
}

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function now(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

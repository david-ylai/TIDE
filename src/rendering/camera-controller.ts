import type { BattlePresentationPhase, BattleState, UIState } from "../app/game-types";
import type { SoldierStore } from "../army/soldier-store";
import { balance } from "../data/balance";

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface CameraTransform extends CameraState {
  scale: number;
  viewportWidth: number;
  viewportHeight: number;
}

export interface WorldBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export class CameraController {
  private state: CameraState = { x: balance.battleWidth / 2, y: balance.battleHeight / 2, zoom: 1 };
  private target: CameraState = { ...this.state };
  private manualUntil = 0;

  reset(battle?: BattleState | null, store?: SoldierStore | null): void {
    this.manualUntil = 0;
    this.target = this.autoTarget(battle ?? null, store ?? null, 1200, 800);
    this.state = { ...this.target };
  }

  update(
    dt: number,
    battle: BattleState | null,
    store: SoldierStore | null,
    viewportWidth: number,
    viewportHeight: number,
    ui: UIState
  ): CameraTransform {
    const now = typeof performance === "undefined" ? 0 : performance.now();
    if (now >= this.manualUntil) this.target = this.autoTarget(battle, store, viewportWidth, viewportHeight);
    this.target.zoom = clamp(this.target.zoom * ui.cameraZoom, 0.52, 1.85);
    this.target.x = clamp(this.target.x + ui.cameraOffset.x, 120, balance.battleWidth - 120);
    this.target.y = clamp(this.target.y + ui.cameraOffset.y, 150, balance.battleHeight - 150);
    const smooth = 1 - Math.exp(-Math.max(0, dt) * 5.5);
    this.state.x += (this.target.x - this.state.x) * smooth;
    this.state.y += (this.target.y - this.state.y) * smooth;
    this.state.zoom += (this.target.zoom - this.state.zoom) * smooth;
    const baseScale = Math.min(viewportWidth / balance.battleWidth, viewportHeight / balance.battleHeight);
    return { ...this.state, scale: baseScale * this.state.zoom, viewportWidth, viewportHeight };
  }

  zoomBy(delta: number): void {
    this.target.zoom = clamp(this.target.zoom * Math.exp(-delta * 0.0012), 0.52, 1.85);
    this.manualUntil = now() + 4000;
  }

  panBy(screenDx: number, screenDy: number, transform: CameraTransform): void {
    this.target.x -= screenDx / Math.max(0.001, transform.scale);
    this.target.y -= screenDy / Math.max(0.001, transform.scale);
    this.target.x = clamp(this.target.x, 120, balance.battleWidth - 120);
    this.target.y = clamp(this.target.y, 150, balance.battleHeight - 150);
    this.manualUntil = now() + 4000;
  }

  snapshot(): CameraState {
    return { ...this.state };
  }

  private autoTarget(
    battle: BattleState | null,
    store: SoldierStore | null,
    viewportWidth: number,
    viewportHeight: number
  ): CameraState {
    if (!battle || !store) return { x: balance.battleWidth / 2, y: 920, zoom: 0.82 };
    const phase = battle.presentation?.phase ?? "DEPLOYMENT";
    const bounds = calculateLivingBounds(store, battle);
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;
    const safeWidth = viewportWidth > 1050 ? Math.max(560, viewportWidth - 540) : viewportWidth * 0.9;
    const safeHeight = viewportHeight * (viewportWidth < 768 ? 0.72 : 0.84);
    const baseScale = Math.min(viewportWidth / balance.battleWidth, viewportHeight / balance.battleHeight);
    const fitZoom = Math.min(
      safeWidth / Math.max(520, bounds.maxX - bounds.minX + 180),
      safeHeight / Math.max(620, bounds.maxY - bounds.minY + 220)
    ) / Math.max(0.001, baseScale);
    const phaseZoom = cameraZoomForPhase(phase);
    const focusY = phase === "DEPLOYMENT" || phase === "ADVANCE"
      ? centerY
      : battle.presentation?.battlelineY ?? centerY;
    return {
      x: clamp(centerX, 260, balance.battleWidth - 260),
      y: clamp(focusY, 330, balance.battleHeight - 330),
      zoom: clamp(Math.min(fitZoom, phaseZoom), 0.62, phaseZoom)
    };
  }
}

export function calculateLivingBounds(store: SoldierStore, battle: BattleState): WorldBounds {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < store.createdCount; i += 1) {
    if (!store.aliveFlags[i]) continue;
    minX = Math.min(minX, store.positionsX[i]);
    maxX = Math.max(maxX, store.positionsX[i]);
    minY = Math.min(minY, store.positionsY[i]);
    maxY = Math.max(maxY, store.positionsY[i]);
  }
  if (battle.hero?.alive) {
    minX = Math.min(minX, battle.hero.x);
    maxX = Math.max(maxX, battle.hero.x);
    minY = Math.min(minY, battle.hero.y);
    maxY = Math.max(maxY, battle.hero.y);
  }
  if (!Number.isFinite(minX)) return { minX: 300, maxX: 900, minY: 450, maxY: 1150 };
  return { minX, maxX, minY, maxY };
}

function cameraZoomForPhase(phase: BattlePresentationPhase): number {
  if (phase === "DEPLOYMENT") return 1.08;
  if (phase === "ADVANCE") return 1.14;
  if (phase === "OPENING_VOLLEY") return 1.26;
  if (phase === "CLASH" || phase === "PRESSURE") return 1.42;
  if (phase === "ROUT") return 1.32;
  return 1.18;
}

function now(): number {
  return typeof performance === "undefined" ? 0 : performance.now();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

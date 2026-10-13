import type { BattleState, CampaignState, StageData, UIState } from "../app/game-types";
import type { SoldierStore } from "../army/soldier-store";
import type { RenderedTroopCounts } from "../debug/count-auditor";
import type { AnimationLabMode, AnimationQuality } from "../animation/animation-types";

export interface RenderFrame {
  campaign: CampaignState;
  ui: UIState;
  battle: BattleState | null;
  soldierStore: SoldierStore | null;
  interpolation: number;
  stage?: StageData;
}

export interface RendererPerformanceSnapshot {
  fps: number;
  averageFps: number;
  minFps: number;
  renderMs: number;
  simulationMs: number;
  renderedSoldiers: number;
  lod: number;
  projectiles: number;
  effects: number;
  effectsEnabled: boolean;
  activeFullAnimations: number;
  simplifiedAnimations: number;
  idleSoldiers: number;
  frontlineSoldiers: number;
  animationUpdateMs: number;
  memoryEstimateBytes: number;
  animationQuality: AnimationQuality;
  animationLabMode: AnimationLabMode;
}

export interface Renderer {
  initialize(canvas: HTMLCanvasElement): void;
  resize(): void;
  render(frame: RenderFrame): void;
  destroy(): void;
  getRenderedSoldierCount(): number;
  getRenderedTroopCounts(): RenderedTroopCounts;
  getRenderedHeroCount(): number;
  getPerformanceSnapshot(): RendererPerformanceSnapshot;
}

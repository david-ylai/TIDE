import type { BattleState, CampaignState, Phase, StageData, TroopTypeId, UIState } from "../app/game-types";
import type { RecruitAmount } from "../army/recruitment-system";
import { countArmyRoster } from "../army/army-roster";
import type { RendererPerformanceSnapshot } from "../rendering/renderer";
import { renderDebugOverlay, updateDebugOverlay } from "./hud/debug-overlay";
import { updateBattleEventBanner } from "./hud/battle-event-banner";
import { updateBattleSituationBanner } from "./hud/battle-situation-banner";
import { updateBottomCommandBar } from "./hud/bottom-command-bar";
import { updateTopBattleHud } from "./hud/top-battle-hud";
import { renderGameShell } from "./game-shell";
import { renderRecruitmentPanel } from "./recruitment-panel";
import { renderResultScreen } from "./result-screen";
import { renderBattleScreen, updateForceSummaries } from "./screens/battle-screen";
import { renderHeroSelectScreen } from "./screens/hero-select-screen";
import { renderMainMenuScreen } from "./screens/main-menu-screen";
import { renderPreparationScreen } from "./screens/preparation-screen";
import { renderStageIntelScreen } from "./screens/stage-intel-screen";
import type { AnimationLabMode, AnimationQuality } from "../animation/animation-types";

export interface UiCallbacks {
  newGame(): void;
  continueGame(): void;
  previewHero(heroId: string): void;
  selectHero(heroId: string): void;
  enterPreparation(): void;
  startBattle(): void;
  setFormation(formationId: string): void;
  setSpeed(speed: 1 | 2 | 4): void;
  togglePause(): void;
  useHeroSkill(): void;
  toggleSettings(): void;
  resetCamera(): void;
  toggleEffects(): void;
  toggleAudio(): void;
  setAnimationQuality(quality: AnimationQuality): void;
  setAnimationLabMode(mode: AnimationLabMode): void;
  enterRecruitment(): void;
  recruit(troopId: TroopTypeId, amount: RecruitAmount): void;
  completeRecruitment(): void;
  retryBattle(): void;
  returnToMenu(): void;
  returnFromPerformance(): void;
  openPerformance(count: number, enemyCount?: number): void;
}

export class ScreenManager {
  constructor(private readonly root: HTMLElement, private readonly callbacks: UiCallbacks) {}

  render(
    campaign: CampaignState,
    ui: UIState,
    stage: StageData,
    battle: BattleState | null,
    auditMessage: string,
    canContinue: boolean,
    performance: RendererPerformanceSnapshot
  ): void {
    const content = this.renderScreen(campaign, ui, stage, battle, canContinue);
    const debug = ui.debugVisible ? renderDebugOverlay(battle, performance, auditMessage) : "";
    this.root.innerHTML = renderGameShell({ phase: ui.currentScreen, content, notice: ui.notice, debug });
    this.bind();
  }

  updateBattle(
    battle: BattleState,
    phase: Phase,
    performance: RendererPerformanceSnapshot,
    debugVisible: boolean
  ): void {
    updateTopBattleHud(this.root, battle, phase);
    updateBottomCommandBar(this.root, battle, phase);
    updateBattleEventBanner(this.root, battle);
    updateBattleSituationBanner(this.root, battle);
    updateForceSummaries(this.root, battle);
    if (debugVisible) updateDebugOverlay(this.root, performance, battle);
  }

  canvas(): HTMLCanvasElement {
    const canvas = this.root.querySelector<HTMLCanvasElement>("#battleCanvas");
    if (!canvas) throw new Error("找不到戰場 Canvas。");
    return canvas;
  }

  private renderScreen(
    campaign: CampaignState,
    ui: UIState,
    stage: StageData,
    battle: BattleState | null,
    canContinue: boolean
  ): string {
    if (ui.currentScreen === "MAIN_MENU") return renderMainMenuScreen(campaign, stage, canContinue, ui.audioMuted);
    if (ui.currentScreen === "HERO_SELECT") return renderHeroSelectScreen(ui);
    if (ui.currentScreen === "STAGE_INTEL") return renderStageIntelScreen(campaign, stage);
    if (ui.currentScreen === "PREPARATION") return renderPreparationScreen(campaign, ui, stage);
    if ((ui.currentScreen === "BATTLE" || ui.currentScreen === "PAUSED") && battle) {
      return renderBattleScreen(campaign, ui, battle, ui.currentScreen);
    }
    if (ui.currentScreen === "RESULT" && battle?.result) {
      return `<main class="screen-layer result-screen-layer">${renderResultScreen(battle.result, battle.isPerformance, countArmyRoster(campaign.armyRoster) > 0)}</main>`;
    }
    if (ui.currentScreen === "RECRUITMENT") {
      return `<main class="screen-layer recruitment-screen-layer">${renderRecruitmentPanel(campaign)}</main>`;
    }
    if (ui.currentScreen === "CHAPTER_COMPLETE") return renderChapterComplete(campaign);
    return renderPreparationScreen(campaign, ui, stage);
  }

  private bind(): void {
    this.on("[data-action='new']", () => this.callbacks.newGame());
    this.on("[data-action='continue']", () => this.callbacks.continueGame());
    this.on("[data-action='prepare']", () => this.callbacks.enterPreparation());
    this.on("[data-action='battle']", () => this.callbacks.startBattle());
    this.on("[data-action='pause']", () => this.callbacks.togglePause());
    this.on("[data-action='skill']", () => this.callbacks.useHeroSkill());
    this.on("[data-action='settings']", () => this.callbacks.toggleSettings());
    this.on("[data-action='camera-reset']", () => this.callbacks.resetCamera());
    this.on("[data-action='effects-toggle']", () => this.callbacks.toggleEffects());
    this.on("[data-action='audio']", () => this.callbacks.toggleAudio());
    this.on("[data-action='recruitment']", () => this.callbacks.enterRecruitment());
    this.on("[data-action='complete-recruitment']", () => this.callbacks.completeRecruitment());
    this.on("[data-action='retry']", () => this.callbacks.retryBattle());
    this.on("[data-action='menu']", () => this.callbacks.returnToMenu());
    this.on("[data-action='performance-back']", () => this.callbacks.returnFromPerformance());
    this.root.querySelectorAll<HTMLButtonElement>("[data-hero-preview]").forEach(button => button.addEventListener("click", () => this.callbacks.previewHero(button.dataset.heroPreview ?? "warrior")));
    this.root.querySelectorAll<HTMLButtonElement>("[data-action='confirm-hero']").forEach(button => button.addEventListener("click", () => this.callbacks.selectHero(button.dataset.hero ?? "warrior")));
    this.root.querySelectorAll<HTMLButtonElement>("[data-speed]").forEach(button => button.addEventListener("click", () => this.callbacks.setSpeed(Number(button.dataset.speed) as 1 | 2 | 4)));
    this.root.querySelectorAll<HTMLButtonElement>("[data-formation]").forEach(button => button.addEventListener("click", () => this.callbacks.setFormation(button.dataset.formation ?? "standard")));
    this.root.querySelectorAll<HTMLButtonElement>("[data-recruit]").forEach(button => button.addEventListener("click", () => this.callbacks.recruit(button.dataset.recruit as TroopTypeId, parseAmount(button.dataset.amount))));
    this.root.querySelectorAll<HTMLButtonElement>("[data-performance]").forEach(button => button.addEventListener("click", () => this.callbacks.openPerformance(
      Number(button.dataset.performance ?? 800),
      button.dataset.enemyCount ? Number(button.dataset.enemyCount) : undefined
    )));
    this.root.querySelectorAll<HTMLButtonElement>("[data-animation-quality]").forEach(button => button.addEventListener("click", () => {
      this.callbacks.setAnimationQuality((button.dataset.animationQuality ?? "medium") as AnimationQuality);
    }));
    this.root.querySelectorAll<HTMLButtonElement>("[data-animation-mode]").forEach(button => button.addEventListener("click", () => {
      this.callbacks.setAnimationLabMode((button.dataset.animationMode ?? "mixed") as AnimationLabMode);
    }));
    this.root.querySelectorAll<HTMLButtonElement>("[data-drawer-toggle]").forEach(button => button.addEventListener("click", () => {
      const drawer = this.root.querySelector<HTMLElement>(`[data-drawer='${button.dataset.drawerToggle}']`);
      drawer?.classList.toggle("collapsed");
    }));
  }

  private on(selector: string, callback: () => void): void {
    this.root.querySelectorAll<HTMLButtonElement>(selector).forEach(button => button.addEventListener("click", callback));
  }
}

export function selectDisplayedStage(campaignStage: StageData, battle: BattleState | null): StageData {
  return battle?.stage ?? campaignStage;
}

function renderChapterComplete(campaign: CampaignState): string {
  return `<main class="screen-layer chapter-complete-screen"><div class="chapter-complete-panel"><span>完整戰役完成</span><h1>潮線已穩固</h1><p>勝利 ${campaign.totalVictories} 場 · 軍勢 ${countArmyRoster(campaign.armyRoster)} · 累計傷兵 ${campaign.totalCasualties}</p><button class="game-button primary" data-action="menu">返回主選單</button></div></main>`;
}

function parseAmount(value: string | undefined): RecruitAmount {
  if (value === "max") return "max";
  if (value === "10") return 10;
  if (value === "50") return 50;
  if (value === "100") return 100;
  return 1;
}

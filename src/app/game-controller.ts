import type { CampaignState, StageData, TroopTypeId, UIState } from "./game-types";
import { createDefaultCampaign, createDefaultUi } from "./game-state";
import { PhaseMachine } from "./phase-machine";
import { Logger } from "../infrastructure/logger";
import { validateData } from "../infrastructure/data-validator";
import { SaveStore } from "../infrastructure/save-store";
import { ScreenManager, selectDisplayedStage } from "../ui/screen-manager";
import { StageManager } from "../campaign/stage-manager";
import type { RecruitAmount } from "../army/recruitment-system";
import { BattleEngine } from "../battle/battle-engine";
import { FixedTimestep } from "../battle/fixed-timestep";
import { balance } from "../data/balance";
import { formations } from "../data/formations";
import { CanvasRenderer } from "../rendering/canvas-renderer";
import { CountAuditor } from "../debug/count-auditor";
import {
  applyBattleResult,
  beginRecruitment,
  completeRecruitment,
  recruitDuringCampaign
} from "../campaign/campaign-manager";
import { createPerformanceRoster, createPerformanceStage } from "../debug/performance-lab";
import { countArmyRoster } from "../army/army-roster";
import type { AnimationLabMode, AnimationQuality } from "../animation/animation-types";
import { GameAudio } from "../audio/game-audio";

export class GameController {
  private readonly logger = new Logger();
  private readonly phase = new PhaseMachine(this.logger);
  private readonly saveStore = new SaveStore();
  private readonly stageManager = new StageManager();
  private readonly renderer = new CanvasRenderer();
  private readonly auditor = new CountAuditor();
  private readonly timestep = new FixedTimestep(1 / balance.simulationHz);
  private readonly audio = new GameAudio();
  private campaign: CampaignState = createDefaultCampaign();
  private ui: UIState = createDefaultUi();
  private readonly screens: ScreenManager;
  private battleEngine: BattleEngine | null = null;
  private lastTime = performance.now();
  private auditMessage = "尚未開始戰鬥";
  private lastLoggedAudit = "";
  private resultIntegrityOk = true;

  constructor(root: HTMLElement) {
    const errors = validateData();
    if (errors.length) {
      this.logger.error("DATA_INVALID", "資料驗證失敗。", errors);
      root.innerHTML = `<main class="fatal"><h1>資料驗證失敗</h1><pre>${JSON.stringify(errors, null, 2)}</pre></main>`;
      throw new Error("資料驗證失敗。");
    }
    this.screens = new ScreenManager(root, {
      newGame: () => this.newGame(),
      continueGame: () => this.continueGame(),
      previewHero: heroId => this.previewHero(heroId),
      selectHero: heroId => this.selectHero(heroId),
      enterPreparation: () => this.enterPreparation(),
      startBattle: () => this.startBattle(),
      setFormation: formationId => this.setFormation(formationId),
      setSpeed: speed => this.setSpeed(speed),
      togglePause: () => this.togglePause(),
      useHeroSkill: () => this.useHeroSkill(),
      toggleSettings: () => this.toggleSettings(),
      resetCamera: () => this.renderer.resetCamera(),
      toggleEffects: () => this.toggleEffects(),
      toggleAudio: () => this.toggleAudio(),
      setAnimationQuality: quality => this.setAnimationQuality(quality),
      setAnimationLabMode: mode => this.setAnimationLabMode(mode),
      enterRecruitment: () => this.enterRecruitment(),
      recruit: (troopTypeId, amount) => this.recruit(troopTypeId, amount),
      completeRecruitment: () => this.completeRecruitment(),
      retryBattle: () => this.retryBattle(),
      returnToMenu: () => this.returnToMenu(),
      returnFromPerformance: () => this.returnFromPerformance(),
      openPerformance: (count, enemyCount) => this.openPerformance(count, enemyCount)
    });
  }

  start(): void {
    this.phase.forceForBoot("MAIN_MENU");
    this.loadMenuCampaignPreview();
    if (typeof location !== "undefined" && new URLSearchParams(location.search).get("debug") === "1") {
      this.ui.debugVisible = true;
    }
    this.syncScreen();
    this.render();
    requestAnimationFrame(time => this.loop(time));
    document.addEventListener("pointerdown", () => {
      this.audio.unlock();
      this.audio.playUiClick();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden && this.phase.current() === "BATTLE") this.pauseBattle();
    });
    document.addEventListener("keydown", event => this.handleKey(event));
  }

  private loop(time: number): void {
    const dt = (time - this.lastTime) / 1000;
    this.lastTime = time;
    const battle = this.battleEngine?.battle ?? null;
    let interpolation = 0;
    const simulationStarted = performance.now();
    if (this.battleEngine && battle && !battle.result && this.phase.current() === "BATTLE") {
      interpolation = this.timestep.consume(dt, battle.speed, () => this.battleEngine?.step(1 / balance.simulationHz));
      if (battle.result) this.handleBattleFinished();
    }
    this.renderer.setSimulationDuration(performance.now() - simulationStarted);
    const activeStage = selectDisplayedStage(this.stageManager.current(this.campaign), battle);
    const frame = {
      campaign: this.campaign,
      ui: this.ui,
      battle,
      soldierStore: this.battleEngine?.store ?? null,
      interpolation,
      stage: activeStage
    };
    this.renderer.render(frame);
    this.audio.update(this.phase.current(), battle);
    if (this.battleEngine && battle) this.auditBattleFrame();
    if (battle && (this.phase.current() === "BATTLE" || this.phase.current() === "PAUSED")) {
      this.screens.updateBattle(
        battle,
        this.phase.current(),
        this.renderer.getPerformanceSnapshotForBattle(frame),
        this.ui.debugVisible
      );
    }
    requestAnimationFrame(next => this.loop(next));
  }

  private handleBattleFinished(): void {
    const result = this.battleEngine?.battle.result;
    if (!result || this.phase.current() !== "BATTLE") return;
    this.resultIntegrityOk = true;
    if (!this.battleEngine?.battle.isPerformance) {
      const application = applyBattleResult(this.campaign, result);
      if (application.applied) {
        const audit = this.auditor.auditBattleApplication(this.campaign, result, application.campaign);
        if (!audit.ok) {
          this.resultIntegrityOk = false;
          this.ui.notice = "戰役數量稽核失敗，本次結果未寫入。";
          this.logger.error("CAMPAIGN_COUNT_AUDIT_FAIL", audit.message, audit);
        } else {
          this.campaign = beginRecruitment(application.campaign, result);
          this.saveStore.save(this.campaign);
        }
      }
    }
    this.transition("RESULT");
    this.render();
  }

  private auditBattleFrame(): void {
    if (!this.battleEngine) return;
    const result = this.auditor.auditBattle(this.battleEngine.battle, this.battleEngine.store, {
      total: this.renderer.getRenderedSoldierCount(),
      byTroop: this.renderer.getRenderedTroopCounts(),
      heroes: this.renderer.getRenderedHeroCount()
    });
    this.auditMessage = result.message;
    if (!result.ok && result.message !== this.lastLoggedAudit) {
      this.lastLoggedAudit = result.message;
      this.logger.error("COUNT_AUDIT_FAIL", "士兵數量稽核失敗。", result);
    }
  }

  private render(): void {
    const activeStage = selectDisplayedStage(this.stageManager.current(this.campaign), this.battleEngine?.battle ?? null);
    this.screens.render(
      this.campaign,
      this.ui,
      activeStage,
      this.battleEngine?.battle ?? null,
      this.auditMessage,
      this.saveStore.has(),
      this.renderer.getPerformanceSnapshot()
    );
    this.renderer.initialize(this.screens.canvas());
  }

  private newGame(): void {
    if (this.saveStore.has() && typeof window !== "undefined" && !window.confirm("開始新戰役將覆蓋目前進度，確定要繼續嗎？")) return;
    const audioMuted = this.ui.audioMuted;
    this.saveStore.clear();
    this.campaign = createDefaultCampaign();
    this.battleEngine = null;
    this.ui = createDefaultUi();
    this.ui.audioMuted = audioMuted;
    this.ui.notice = null;
    this.transition("HERO_SELECT");
    this.render();
  }

  private continueGame(): void {
    try {
      const loaded = this.saveStore.load();
      if (!loaded) return;
      this.campaign = loaded;
      this.battleEngine = null;
      this.ui.notice = null;
      this.transition("CAMPAIGN");
      if (!this.campaign.selectedHeroId) {
        this.transition("HERO_SELECT");
      } else if (this.campaign.recruitmentSession) {
        this.transition("RECRUITMENT");
      } else {
        this.toStageIntel();
      }
      this.render();
    } catch (error) {
      this.ui.notice = error instanceof Error ? error.message : "存檔讀取失敗。";
      this.logger.error("SAVE_LOAD_FAIL", this.ui.notice, error);
      this.render();
    }
  }

  private selectHero(heroId: string): void {
    this.campaign = { ...this.campaign, selectedHeroId: heroId };
    this.transition("CAMPAIGN");
    this.toStageIntel();
    this.saveStore.save(this.campaign);
    this.render();
  }

  private previewHero(heroId: string): void {
    if (this.phase.current() !== "HERO_SELECT") return;
    this.ui.heroPreviewId = heroId;
    this.render();
  }

  private enterPreparation(): void {
    if (this.phase.current() !== "STAGE_INTEL") return;
    this.transition("PREPARATION");
    this.render();
  }

  private startBattle(): void {
    this.startBattleWith(this.campaign, this.stageManager.current(this.campaign), false);
  }

  private startBattleWith(campaign: CampaignState, stage: StageData, isPerformance: boolean): void {
    if (countArmyRoster(campaign.armyRoster) <= 0) {
      this.ui.notice = "目前沒有可出戰士兵。請返回招募或重新開始戰役。";
      this.render();
      return;
    }
    try {
      const engine = new BattleEngine(campaign, stage, this.ui.selectedFormationId, {
        isPerformance,
        animationQuality: this.ui.animationQuality
      });
      const openingAudit = this.auditor.auditNextBattleOpening(campaign, engine.battle, engine.store);
      if (!openingAudit.ok) {
        this.ui.notice = "開戰數量稽核失敗，戰鬥未啟動。";
        this.logger.error("BATTLE_OPENING_AUDIT_FAIL", openingAudit.message, openingAudit);
        this.render();
        return;
      }
      if (!this.transition("BATTLE")) return;
      this.battleEngine = engine;
      this.resultIntegrityOk = true;
      this.ui.notice = isPerformance ? "效能測試不會修改戰役進度。" : null;
      this.auditMessage = openingAudit.message;
      this.timestep.reset();
      this.renderer.resetCamera();
      this.render();
    } catch (error) {
      this.ui.notice = error instanceof Error ? error.message : "戰鬥啟動失敗。";
      this.logger.error("BATTLE_START_FAIL", this.ui.notice, error);
      this.render();
    }
  }

  private setFormation(formationId: string): void {
    const currentPhase = this.phase.current();
    if (currentPhase !== "PREPARATION" && currentPhase !== "BATTLE" && currentPhase !== "PAUSED") return;
    this.ui.selectedFormationId = formationId;
    if (currentPhase === "BATTLE" || currentPhase === "PAUSED") {
      this.battleEngine?.setFormation(formationId);
      this.ui.notice = `切換為：${formations.find(item => item.id === formationId)?.name ?? "標準陣型"}`;
    }
    this.render();
  }

  private setSpeed(speed: 1 | 2 | 4): void {
    if (this.battleEngine) this.battleEngine.battle.speed = speed;
    this.render();
  }

  private togglePause(): void {
    if (!this.battleEngine || this.battleEngine.battle.result) return;
    if (this.phase.current() === "BATTLE") this.pauseBattle();
    else if (this.phase.current() === "PAUSED") {
      this.transition("BATTLE");
      this.timestep.reset();
      this.render();
    }
  }

  private pauseBattle(): void {
    if (this.transition("PAUSED")) {
      this.timestep.reset();
      this.render();
    }
  }

  private useHeroSkill(): void {
    if (this.phase.current() !== "BATTLE" || !this.battleEngine) return;
    if (this.battleEngine.useHeroSkill()) this.render();
  }

  private toggleSettings(): void {
    if (this.phase.current() !== "BATTLE" && this.phase.current() !== "PAUSED") return;
    this.ui.openPanel = this.ui.openPanel === "settings" ? null : "settings";
    this.render();
  }

  private toggleEffects(): void {
    const enabled = !this.renderer.getPerformanceSnapshot().effectsEnabled;
    this.renderer.setEffectsEnabled(enabled);
    this.render();
  }

  private toggleAudio(): void {
    this.ui.audioMuted = !this.ui.audioMuted;
    this.audio.setMuted(this.ui.audioMuted);
    if (!this.ui.audioMuted) this.audio.unlock();
    this.render();
  }

  private setAnimationQuality(quality: AnimationQuality): void {
    this.ui.animationQuality = quality;
    this.battleEngine?.setAnimationQuality(quality);
    this.render();
  }

  private setAnimationLabMode(mode: AnimationLabMode): void {
    this.battleEngine?.setAnimationLabMode(mode);
    this.render();
  }

  private enterRecruitment(): void {
    const result = this.battleEngine?.battle.result;
    if (!result || !this.resultIntegrityOk) return;
    if (this.battleEngine?.battle.isPerformance) {
      this.returnFromPerformance();
      return;
    }
    this.campaign = beginRecruitment(this.campaign, result);
    this.battleEngine = null;
    this.transition("RECRUITMENT");
    this.saveStore.save(this.campaign);
    this.render();
  }

  private recruit(troopTypeId: TroopTypeId, amount: RecruitAmount): void {
    if (this.phase.current() !== "RECRUITMENT") return;
    const before = this.campaign;
    const candidate = recruitDuringCampaign(before, troopTypeId, amount);
    const audit = this.auditor.auditRecruitment(before, candidate);
    if (!audit.ok) {
      this.ui.notice = "招募數量稽核失敗，本次招募未寫入。";
      this.logger.error("RECRUITMENT_AUDIT_FAIL", audit.message, audit);
      this.render();
      return;
    }
    this.campaign = candidate;
    this.ui.notice = null;
    this.saveStore.save(this.campaign);
    this.render();
  }

  private completeRecruitment(): void {
    if (this.phase.current() !== "RECRUITMENT") return;
    const sessionAudit = this.auditor.auditRecruitment(this.campaign, this.campaign);
    if (!sessionAudit.ok) {
      this.ui.notice = "招募結算數量稽核失敗，無法進入下一關。";
      this.logger.error("RECRUITMENT_COMPLETE_AUDIT_FAIL", sessionAudit.message, sessionAudit);
      this.render();
      return;
    }
    const advance = completeRecruitment(this.campaign);
    const wasDefeatRecovery = this.campaign.recruitmentSession?.outcome === "enemy";
    this.campaign = advance.campaign;
    this.saveStore.save(this.campaign);
    if (advance.campaignComplete) {
      this.transition("CHAPTER_COMPLETE");
    } else {
      this.transition("STAGE_INTEL");
    }
    if (wasDefeatRecovery) this.ui.notice = "敗戰整備完成，軍隊已重整並保留在本關。";
    this.render();
  }

  private retryBattle(): void {
    const result = this.battleEngine?.battle.result;
    if (!result || result.victor !== "enemy") return;
    if (this.campaign.recruitmentSession?.outcome === "enemy") {
      this.campaign = completeRecruitment(this.campaign).campaign;
      this.saveStore.save(this.campaign);
    }
    this.startBattleWith(this.campaign, this.stageManager.current(this.campaign), false);
  }

  private returnToMenu(): void {
    this.battleEngine = null;
    this.ui.notice = null;
    this.transition("MAIN_MENU");
    this.render();
  }

  private returnFromPerformance(): void {
    if (!this.battleEngine?.battle.isPerformance) return;
    this.battleEngine = null;
    this.phase.forceForDebug("PREPARATION");
    this.syncScreen();
    this.renderer.resetCamera();
    this.render();
  }

  private openPerformance(count: number, enemyCount = count): void {
    if (this.phase.current() !== "PREPARATION") {
      this.phase.forceForDebug("PREPARATION");
      this.syncScreen();
    }
    const stage = createPerformanceStage(count, enemyCount);
    this.renderer.resetPerformance();
    const performanceCampaign: CampaignState = {
      ...this.campaign,
      selectedHeroId: this.campaign.selectedHeroId ?? "warrior",
      armyRoster: createPerformanceRoster(stage.recommendedPower)
    };
    this.startBattleWith(performanceCampaign, stage, true);
  }

  private toStageIntel(): void {
    this.transition("STAGE_INTEL");
  }

  private transition(to: Parameters<PhaseMachine["transition"]>[0]): boolean {
    const changed = this.phase.transition(to);
    if (changed) this.syncScreen();
    return changed;
  }

  private syncScreen(): void {
    this.ui.currentScreen = this.phase.current();
    if (this.battleEngine) this.battleEngine.battle.paused = this.phase.current() === "PAUSED";
  }

  private handleKey(event: KeyboardEvent): void {
    if (event.code === "Space") {
      event.preventDefault();
      this.togglePause();
    }
    if (event.key === "q" || event.key === "Q") this.useHeroSkill();
    if (event.key === "1") this.setSpeed(1);
    if (event.key === "2") this.setSpeed(2);
    if (event.key === "4") this.setSpeed(4);
    if (event.key === "F3") {
      event.preventDefault();
      this.ui.debugVisible = !this.ui.debugVisible;
      this.render();
    }
    if (event.key === "Escape" && this.ui.openPanel === "settings") this.toggleSettings();
  }

  private loadMenuCampaignPreview(): void {
    if (!this.saveStore.has()) return;
    try {
      const saved = this.saveStore.load();
      if (saved) this.campaign = saved;
    } catch (error) {
      this.ui.notice = error instanceof Error ? error.message : "存檔預覽失敗。";
      this.logger.error("SAVE_PREVIEW_FAIL", this.ui.notice, error);
    }
  }
}

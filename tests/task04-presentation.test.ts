import { describe, expect, it } from "vitest";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import {
  selectBattleSituation,
  updateBattlePresentation
} from "../src/battle/battle-presentation";
import { stages } from "../src/data/stages";
import { createPerformanceStage } from "../src/debug/performance-lab";
import { getMoraleStatus, renderTopBattleHud } from "../src/ui/hud/top-battle-hud";
import { renderMainMenuScreen } from "../src/ui/screens/main-menu-screen";
import { renderBattleScreen } from "../src/ui/screens/battle-screen";

describe("Task 04 presentation and fixed HUD", () => {
  it("renders a campaign-aware battlefield menu with the primary continue action", () => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = "warrior";
    campaign.stageIndex = 3;
    campaign.armyRoster = { swordsman: 42, phalanx: 16, archer: 20 };
    const html = renderMainMenuScreen(campaign, stages[3], true, false);
    expect(html).toContain("main-menu-command");
    expect(html).toContain("campaign-resume-strip");
    expect(html).toContain("狹窄入口");
    expect(html).toContain("戰士");
    expect(html).toContain(">78<");
    expect(html).toContain('class="game-button primary" data-action="continue"');
    expect(html).toContain('data-action="audio"');
  });

  it("keeps aggregate morale in a fixed screen HUD with readable states", () => {
    const campaign = createDefaultCampaign();
    const engine = new BattleEngine(campaign, stages[0], "standard");
    engine.battle.presentation!.playerMorale = 0.34;
    const html = renderTopBattleHud(engine.battle, "BATTLE");
    expect(html).toContain("fixed-army-morale");
    expect(html).toContain("全軍士氣");
    expect(html).toContain("瀕臨潰退");
    expect(html).toContain('data-hud-bar="player-morale"');
    expect(html).not.toContain('data-hud-bar="enemy-morale"');
    expect(getMoraleStatus(0.8).tone).toBe("stable");
    expect(getMoraleStatus(0.5).tone).toBe("wavering");
    expect(getMoraleStatus(0.2).tone).toBe("critical");
  });

  it("derives a low-frequency flank cue without changing combat values", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 30, phalanx: 10, archer: 10 };
    const engine = new BattleEngine(campaign, createPerformanceStage(50), "standard");
    const player = engine.battle.playerGroups[0];
    const enemy = engine.battle.enemyGroups.find(group => group.troopTypeId === "swordsman")!;
    engine.battle.elapsedTime = 5;
    engine.battle.presentation!.phase = "CLASH";
    engine.battle.presentation!.phaseElapsed = 2;
    player.centerY = 800;
    enemy.centerY = 590;
    enemy.centerX = 840;
    const openingCounts = engine.battle.playerGroups.map(group => group.aliveCount);
    expect(selectBattleSituation(engine.battle)).toBe("FLANK_THREAT");
    updateBattlePresentation(engine.battle, 0.1);
    expect(engine.battle.presentation?.situationCue).toBe("FLANK_THREAT");
    expect(engine.battle.presentation?.situationRemaining).toBeGreaterThan(2);
    expect(engine.battle.playerGroups.map(group => group.aliveCount)).toEqual(openingCounts);
  });

  it("shows phase, tactical cue and combat formation controls together", () => {
    const campaign = createDefaultCampaign();
    const ui = createDefaultUi();
    const engine = new BattleEngine(campaign, stages[0], "standard");
    engine.battle.presentation!.situationCue = "FRONT_PRESSURE";
    const html = renderBattleScreen(campaign, ui, engine.battle, "BATTLE");
    expect(html).toContain("battle-situation-banner visible");
    expect(html).toContain("正面戰線承受壓力");
    expect(html).toContain("battle-formation-switcher");
    expect(html).toContain("battle-phase-line");
  });
});

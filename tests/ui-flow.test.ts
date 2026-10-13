import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { applyBattleResult, beginRecruitment } from "../src/campaign/campaign-manager";
import { createPerformanceStage } from "../src/debug/performance-lab";
import { stages } from "../src/data/stages";
import { renderBattleHud } from "../src/ui/battle-hud";
import { renderRecruitmentPanel } from "../src/ui/recruitment-panel";
import { renderResultScreen } from "../src/ui/result-screen";
import { selectDisplayedStage } from "../src/ui/screen-manager";
import { createTestBattleResult } from "./fixtures";

describe("UI flow rendering", () => {
  it("uses the active performance stage snapshot instead of the campaign stage", () => {
    const campaign = createDefaultCampaign();
    const performance = createPerformanceStage(800);
    campaign.armyRoster = { swordsman: 800, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, performance, "standard", { isPerformance: true });
    expect(selectDisplayedStage(stages[0], engine.battle).id).toBe("performance-800");
    expect(selectDisplayedStage(stages[0], null).id).toBe("1-1");
  });

  it("renders per-troop results and different victory and defeat actions", () => {
    const victory = renderResultScreen(createTestBattleResult(), false);
    const defeat = renderResultScreen(createTestBattleResult({ victor: "enemy" }), false);
    expect(victory).toContain("本關傷兵");
    expect(victory).toContain("所有傷兵將於下一場戰鬥全部歸隊");
    expect(victory).toContain("進入戰後招募");
    expect(victory).not.toContain("重試本關");
    expect(defeat).toContain("敗戰補給");
    expect(defeat).toContain("領取補給並整備");
    expect(defeat).toContain("直接重試");
    expect(defeat).not.toContain("進入戰後招募");
  });

  it("renders all recruitment batch buttons and current session counts", () => {
    const campaign = createDefaultCampaign();
    const result = createTestBattleResult({ battleId: "ui-recruit" });
    const applied = applyBattleResult(campaign, result).campaign;
    const recruitment = beginRecruitment(applied, result);
    const html = renderRecruitmentPanel(recruitment);
    expect(html).toContain("data-amount=\"1\"");
    expect(html).toContain("data-amount=\"10\"");
    expect(html).toContain("data-amount=\"50\"");
    expect(html).toContain("data-amount=\"100\"");
    expect(html).toContain("data-amount=\"max\"");
    expect(html).toContain("確認軍備，前往下一關");
  });

  it("labels defeat recruitment as a same-stage recovery", () => {
    const campaign = createDefaultCampaign();
    campaign.gold = 0;
    const result = createTestBattleResult({ battleId: "ui-defeat-recruit", victor: "enemy", gold: 30 });
    const applied = applyBattleResult(campaign, result).campaign;
    const recruitment = beginRecruitment(applied, result);
    const html = renderRecruitmentPanel(recruitment);
    expect(html).toContain("敗戰補給");
    expect(html).toContain("重整軍勢");
    expect(html).toContain("整備完成，重試本關");
    expect(html).not.toContain("確認軍備，前往下一關");
  });

  it("renders live soldier, hero, skill and speed HUD values", () => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = "mage";
    const engine = new BattleEngine(campaign, stages[0], "standard");
    const html = renderBattleHud(engine.battle, "BATTLE");
    expect(html).toContain("我方 24");
    expect(html).toContain("敵方 12");
    expect(html).toContain("法師");
    expect(html).toContain("1x");
  });
});

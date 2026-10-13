import { describe, expect, it } from "vitest";
import { CountAuditor } from "../src/debug/count-auditor";
import { BattleEngine } from "../src/battle/battle-engine";
import { createDefaultCampaign } from "../src/app/game-state";
import { stages } from "../src/data/stages";
import { applyBattleResult, beginRecruitment, recruitDuringCampaign } from "../src/campaign/campaign-manager";
import { createTestBattleResult } from "./fixtures";

describe("CountAuditor", () => {
  it("accepts matching logical, store and rendered counts", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 800, phalanx: 0, archer: 0 };
    const engine = new BattleEngine(campaign, stages[0], "standard");
    const rendered = engine.store.getAliveCount();
    const result = new CountAuditor().audit(engine.battle, engine.store, rendered);
    expect(result.ok).toBe(true);
    expect(rendered).toBe(812);
  });

  it("audits every side and troop plus the separate hero render count", () => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = "warrior";
    const engine = new BattleEngine(campaign, stages[0], "standard");
    const result = new CountAuditor().auditBattle(engine.battle, engine.store, {
      total: 36,
      byTroop: { "player:swordsman": 24, "enemy:swordsman": 12 },
      heroes: 1
    });
    expect(result.ok).toBe(true);
    expect(result.troops).toHaveLength(6);
    expect(result.heroExpected).toBe(1);
    expect(result.expectedAlive).toBe(36);
  });

  it("reports mismatches instead of silently repairing counts", () => {
    const campaign = createDefaultCampaign();
    const engine = new BattleEngine(campaign, stages[0], "standard");
    engine.battle.playerGroups[0].aliveCount -= 1;
    const result = new CountAuditor().auditBattle(engine.battle, engine.store, { total: 36 });
    expect(result.ok).toBe(false);
    expect(result.message).toContain("mismatch");
  });

  it("audits battle writeback and cumulative recruitment", () => {
    const campaign = createDefaultCampaign();
    const battleResult = createTestBattleResult({ battleId: "campaign-audit" });
    const afterBattle = applyBattleResult(campaign, battleResult).campaign;
    const auditor = new CountAuditor();
    expect(auditor.auditBattleApplication(campaign, battleResult, afterBattle).ok).toBe(true);
    const recruitment = beginRecruitment(afterBattle, battleResult);
    const recruited = recruitDuringCampaign(recruitment, "archer", 1);
    expect(auditor.auditRecruitment(recruitment, recruited).ok).toBe(true);
    recruited.armyRoster.archer += 1;
    expect(auditor.auditRecruitment(recruitment, recruited).ok).toBe(false);
  });
});

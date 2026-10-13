import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import {
  applyBattleResult,
  beginRecruitment,
  completeRecruitment,
  recruitDuringCampaign
} from "../src/campaign/campaign-manager";
import { stages } from "../src/data/stages";
import { CountAuditor } from "../src/debug/count-auditor";
import { createTestBattleResult } from "./fixtures";

describe("Campaign flow", () => {
  it("starts a new campaign with an explicit 24-swordsman roster", () => {
    expect(createDefaultCampaign().armyRoster).toEqual({ swordsman: 24, phalanx: 0, archer: 0 });
  });

  it("refuses a zero roster instead of creating hidden soldiers", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 0, phalanx: 0, archer: 0 };
    expect(() => new BattleEngine(campaign, stages[0], "standard")).toThrow("軍隊名冊目前為 0");
  });

  it("only advances after a victory recruitment session is completed", () => {
    const campaign = createDefaultCampaign();
    const result = createTestBattleResult();
    const applied = applyBattleResult(campaign, result).campaign;
    expect(applied.stageIndex).toBe(0);
    expect(applied.totalVictories).toBe(1);
    const recruitment = beginRecruitment(applied, result);
    expect(recruitment.stageIndex).toBe(0);
    const advanced = completeRecruitment(recruitment).campaign;
    expect(advanced.stageIndex).toBe(1);
  });

  it("grants defeat supply and allows recruitment without advancing the stage", () => {
    const campaign = createDefaultCampaign();
    campaign.gold = 0;
    const result = createTestBattleResult({ victor: "enemy", battleId: "defeat-1", gold: 30 });
    const applied = applyBattleResult(campaign, result).campaign;
    expect(applied.gold).toBe(30);
    expect(applied.totalVictories).toBe(0);
    expect(applied.stageIndex).toBe(0);
    const duplicate = applyBattleResult(applied, result);
    expect(duplicate.applied).toBe(false);
    expect(duplicate.campaign.gold).toBe(30);
    let recruitment = beginRecruitment(applied, result);
    expect(recruitment.recruitmentSession?.outcome).toBe("enemy");
    recruitment = recruitDuringCampaign(recruitment, "swordsman", 1);
    const recovered = completeRecruitment(recruitment).campaign;
    expect(recovered.stageIndex).toBe(0);
    expect(recovered.armyRoster.swordsman).toBe(25);
    expect(recovered.gold).toBe(20);
  });

  it("applies a battle result once, so retry cannot duplicate reward or losses", () => {
    const campaign = createDefaultCampaign();
    const result = createTestBattleResult({ battleId: "idempotent-result" });
    const first = applyBattleResult(campaign, result);
    const second = applyBattleResult(first.campaign, result);
    expect(first.applied).toBe(true);
    expect(second.applied).toBe(false);
    expect(second.campaign.gold).toBe(first.campaign.gold);
    expect(second.campaign.armyRoster).toEqual(first.campaign.armyRoster);
    expect(second.campaign.totalCasualties).toBe(first.campaign.totalCasualties);
  });

  it("keeps every wounded soldier in the roster and restores the next BattleArmy", () => {
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 24, phalanx: 6, archer: 5 };
    const result = createTestBattleResult({
      battleId: "full-wounded-recovery",
      opening: campaign.armyRoster,
      surviving: { swordsman: 0, phalanx: 0, archer: 0 }
    });
    let next = applyBattleResult(campaign, result).campaign;
    expect(next.armyRoster).toEqual(campaign.armyRoster);
    expect(next.totalCasualties).toBe(35);
    next = beginRecruitment(next, result);
    next = completeRecruitment(next).campaign;
    const engine = new BattleEngine(next, stages[next.stageIndex], "standard");
    expect(engine.battle.beforeBattleRoster).toEqual(campaign.armyRoster);
    expect(engine.store.countAlive("player")).toBe(35);
  });

  it("uses the post-recruitment roster as the next battle opening roster", () => {
    const campaign = createDefaultCampaign();
    const result = createTestBattleResult({ battleId: "next-opening" });
    let next = applyBattleResult(campaign, result).campaign;
    next = beginRecruitment(next, result);
    next = recruitDuringCampaign(next, "swordsman", 10);
    next = completeRecruitment(next).campaign;
    const engine = new BattleEngine(next, stages[next.stageIndex], "standard");
    expect(engine.battle.beforeBattleRoster).toEqual(next.armyRoster);
    expect(new CountAuditor().auditNextBattleOpening(next, engine.battle, engine.store).ok).toBe(true);
  });
});

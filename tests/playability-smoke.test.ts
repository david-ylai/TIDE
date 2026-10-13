import { describe, expect, it } from "vitest";
import type { CampaignState, StageData } from "../src/app/game-types";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import {
  applyBattleResult,
  beginRecruitment,
  completeRecruitment,
  recruitDuringCampaign
} from "../src/campaign/campaign-manager";
import { stages } from "../src/data/stages";

const heroIds = ["warrior", "archer", "mage"] as const;

describe("Playability smoke", () => {
  it.each(heroIds)("lets %s complete the first stage with finite state", heroId => {
    const campaign = createDefaultCampaign(101);
    campaign.selectedHeroId = heroId;
    const engine = runBattle(campaign);
    expect(engine.battle.result?.victor).toBe("player");
    expect(engine.battle.result?.statistics.openingPlayerSoldiers).toBe(24);
    expect(allBattleNumbersAreFinite(engine)).toBe(true);
  });

  it.each(heroIds)("lets balanced %s recruitment complete the first five stages", heroId => {
    let campaign = createDefaultCampaign(202);
    campaign.selectedHeroId = heroId;
    for (let stageNumber = 0; stageNumber < 5; stageNumber += 1) {
      const engine = runBattle(campaign);
      const result = engine.battle.result;
      if (!result) throw new Error(`battle timeout at ${campaign.stageIndex}`);
      expect(result.victor).toBe("player");
      campaign = applyBattleResult(campaign, result).campaign;
      campaign = beginRecruitment(campaign, result);
      campaign = balancedRecruit(campaign);
      campaign = completeRecruitment(campaign).campaign;
      expect(allBattleNumbersAreFinite(engine)).toBe(true);
    }
    expect(campaign.stageIndex).toBe(5);
  });

  it.each(stages.map(stage => [stage.id, stage] as const))(
    "loads and resolves every configured stage: %s",
    (_stageId, stage) => {
      const campaign = createDefaultCampaign(909);
      campaign.selectedHeroId = "warrior";
      campaign.armyRoster = { swordsman: 240, phalanx: 100, archer: 100 };
      const engine = runBattle(campaign, stage);
      expect(engine.battle.result?.victor).toBe("player");
      expect(allBattleNumbersAreFinite(engine)).toBe(true);
    }
  );
});

function runBattle(campaign: CampaignState, stage: StageData = stages[campaign.stageIndex]): BattleEngine {
  const engine = new BattleEngine(campaign, stage, "standard", {
    battleId: `smoke-${campaign.selectedHeroId}-${stage.id}-${campaign.campaignSeed}`
  });
  for (let tick = 0; tick < 6000 && !engine.battle.result; tick += 1) {
    if (shouldUseSkill(engine)) engine.useHeroSkill();
    engine.step(0.05);
  }
  return engine;
}

function shouldUseSkill(engine: BattleEngine): boolean {
  const hero = engine.battle.hero;
  if (!hero?.alive || hero.skillCooldownRemaining > 0) return false;
  return engine.battle.enemyGroups.some(
    group => group.aliveCount > 0 && Math.hypot(group.centerX - hero.x, group.centerY - hero.y) <= 300
  );
}

function balancedRecruit(campaign: CampaignState): CampaignState {
  let next = campaign;
  const rotation = ["phalanx", "archer", "swordsman", "swordsman"] as const;
  let cursor = 0;
  while (next.gold >= 10) {
    const beforeGold = next.gold;
    next = recruitDuringCampaign(next, rotation[cursor % rotation.length], 1);
    cursor += 1;
    if (next.gold === beforeGold && cursor % rotation.length === 0) break;
  }
  return next;
}

function allBattleNumbersAreFinite(engine: BattleEngine): boolean {
  const battle = engine.battle;
  const values = [
    battle.elapsedTime,
    battle.simulationTick,
    ...battle.playerGroups.flatMap(group => [group.centerX, group.centerY, group.aliveCount, group.casualtyAccumulator]),
    ...battle.enemyGroups.flatMap(group => [group.centerX, group.centerY, group.aliveCount, group.casualtyAccumulator]),
    ...(battle.hero ? [battle.hero.x, battle.hero.y, battle.hero.hp, battle.hero.damageDealt] : []),
    ...Object.values(battle.battleStatistics).filter((value): value is number => typeof value === "number")
  ];
  return values.every(value => Number.isFinite(value));
}

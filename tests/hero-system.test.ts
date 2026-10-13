import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { stages } from "../src/data/stages";

describe("Hero battle system", () => {
  it.each([
    ["warrior", "melee"],
    ["archer", "ranged"],
    ["mage", "mage"]
  ] as const)("creates %s as a separate %s battle entity", (heroId, roleType) => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = heroId;
    const engine = new BattleEngine(campaign, stages[0], "standard");
    expect(engine.battle.hero).toMatchObject({ heroId, roleType, alive: true });
    expect(engine.store.countCreated("player")).toBe(24);
    expect(engine.battle.battleStatistics.openingPlayerSoldiers).toBe(24);
  });

  it("applies each hero passive to the intended army groups", () => {
    const warrior = engineFor("warrior", { swordsman: 10, phalanx: 5, archer: 4 });
    expect(warrior.battle.playerGroups.find(group => group.troopTypeId === "swordsman")?.damageTakenMultiplier).toBe(0.9);
    expect(warrior.battle.playerGroups.find(group => group.troopTypeId === "archer")?.damageTakenMultiplier).toBe(1);

    const archer = engineFor("archer", { swordsman: 10, phalanx: 5, archer: 4 });
    expect(archer.battle.playerGroups.find(group => group.troopTypeId === "archer")?.rangeMultiplier).toBe(1.08);

    const mage = engineFor("mage", { swordsman: 10, phalanx: 5, archer: 4 });
    expect(mage.battle.playerGroups.every(group => group.damageMultiplier === 1.05)).toBe(true);
  });

  it("uses a skill once, enforces cooldown and freezes the cooldown while paused", () => {
    const engine = engineFor("archer");
    expect(engine.useHeroSkill()).toBe(true);
    expect(engine.useHeroSkill()).toBe(false);
    const cooldown = engine.battle.hero?.skillCooldownRemaining ?? 0;
    engine.battle.paused = true;
    const tick = engine.battle.simulationTick;
    engine.step(1);
    expect(engine.battle.simulationTick).toBe(tick);
    expect(engine.battle.hero?.skillCooldownRemaining).toBe(cooldown);
    engine.battle.paused = false;
    engine.step(0.5);
    expect(engine.battle.hero?.skillCooldownRemaining).toBeLessThan(cooldown);
  });

  it("stops a downed hero from attacking and restores the hero in a new battle", () => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = "mage";
    const first = new BattleEngine(campaign, stages[0], "standard");
    if (!first.battle.hero) throw new Error("hero missing");
    first.battle.hero.alive = false;
    first.battle.hero.hp = 0;
    const damage = first.battle.hero.damageDealt;
    first.step(0.5);
    expect(first.battle.hero.damageDealt).toBe(damage);

    const next = new BattleEngine(campaign, stages[1], "standard");
    expect(next.battle.hero?.alive).toBe(true);
    expect(next.battle.hero?.hp).toBe(next.battle.hero?.maxHp);
  });
});

function engineFor(heroId: string, roster = { swordsman: 24, phalanx: 0, archer: 0 }): BattleEngine {
  const campaign = createDefaultCampaign();
  campaign.selectedHeroId = heroId;
  campaign.armyRoster = roster;
  return new BattleEngine(campaign, stages[0], "standard");
}

import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { createArmyGroup } from "../src/army/army-group";
import { FormationSystem } from "../src/army/formation-system";
import { calculateFormationLayout } from "../src/army/soldier-layout";
import { SoldierStore } from "../src/army/soldier-store";
import { BattleEngine } from "../src/battle/battle-engine";
import { balance } from "../src/data/balance";
import { formations } from "../src/data/formations";
import { stages } from "../src/data/stages";

describe("Dynamic player formation", () => {
  it("promotes a rear soldier into a front slot immediately after a frontline loss", () => {
    const store = new SoldierStore(32);
    const group = createArmyGroup(1, "player", "swordsman", 18, 600, 1000, "standard");
    const ids = store.createBatch(
      group.id,
      0,
      "player",
      group.totalCount,
      group.centerX,
      group.centerY,
      Array.from({ length: group.totalCount }, () => ({ x: 0, y: 0 }))
    );
    const system = new FormationSystem();
    system.apply(group, store, 77);
    for (let tick = 0; tick < 30; tick += 1) system.updateSoldiers(group, store, 0.05, 77);

    const formation = formations.find(item => item.id === "standard") ?? formations[0];
    const perRow = calculateFormationLayout(
      group.totalCount,
      balance.battleWidth * formation.widthMultiplier,
      14,
      formation.depthSpacing,
      "standard"
    ).perRow;
    const promotedId = ids[perRow];
    const previousOffsetY = store.formationOffsetY[promotedId];
    const previousPositionY = store.positionsY[promotedId];

    store.markDead(ids[0], 10);
    group.aliveCount -= 1;
    system.updateSoldiers(group, store, 0.05, 77);

    expect(store.formationOffsetY[promotedId]).toBeLessThan(previousOffsetY - 5);
    expect(store.positionsY[promotedId]).toBeLessThan(previousPositionY);
    expect(store.aliveInGroup(group.id)).toBe(group.aliveCount);
  });

  it("keeps each troop group close to its role band while the common anchor advances", () => {
    const campaign = createDefaultCampaign(301);
    campaign.selectedHeroId = "warrior";
    campaign.armyRoster = { swordsman: 40, phalanx: 16, archer: 18 };
    const engine = new BattleEngine(campaign, stages[0], "standard");
    for (let tick = 0; tick < 80; tick += 1) engine.step(0.05);

    const anchor = engine.getFormationAnchor();
    const formation = formations.find(item => item.id === anchor.formationId) ?? formations[0];
    for (const group of engine.battle.playerGroups) {
      const offset = formation.roleLayout.troops[group.troopTypeId];
      const distance = Math.hypot(
        group.centerX - (anchor.x + offset.x),
        group.centerY - (anchor.y + offset.y)
      );
      expect(distance).toBeLessThan(95);
    }
  });

  it.each([
    ["warrior", "standard"],
    ["warrior", "shieldwall"],
    ["archer", "protect"],
    ["mage", "shieldwall"]
  ] as const)("pulls %s back toward its reserved slot in %s", (heroId, formationId) => {
    const campaign = createDefaultCampaign(411);
    campaign.selectedHeroId = heroId;
    campaign.armyRoster = { swordsman: 30, phalanx: 12, archer: 12 };
    const engine = new BattleEngine(campaign, stages[0], formationId);
    const hero = engine.battle.hero;
    if (!hero) throw new Error("測試英雄未建立");
    const anchor = engine.getFormationAnchor();
    hero.x = anchor.x;
    hero.y = anchor.y - 420;
    hero.previousX = hero.x;
    hero.previousY = hero.y;
    const beforeY = hero.y;

    engine.step(0.05);

    expect(hero.y).toBeGreaterThan(beforeY);
    expect(hero.targetGroupId).toBeNull();
  });

  it("reassigns slots without teleporting soldiers when formation changes in battle", () => {
    const campaign = createDefaultCampaign(512);
    campaign.armyRoster = { swordsman: 32, phalanx: 12, archer: 10 };
    const engine = new BattleEngine(campaign, stages[0], "standard");
    for (let tick = 0; tick < 10; tick += 1) engine.step(0.05);
    const beforeX = Array.from(engine.store.positionsX.slice(0, engine.store.createdCount));
    const beforeY = Array.from(engine.store.positionsY.slice(0, engine.store.createdCount));

    engine.setFormation("protect");

    expect(Array.from(engine.store.positionsX.slice(0, engine.store.createdCount))).toEqual(beforeX);
    expect(Array.from(engine.store.positionsY.slice(0, engine.store.createdCount))).toEqual(beforeY);
    expect(engine.getFormationAnchor().transitionRemaining).toBe(balance.formation.formationSwitchSeconds);
  });
});

import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { resolveCollisions } from "../src/expedition/battle/collision";
import { CombatSystem, isBracedAgainst } from "../src/expedition/battle/combat";
import { assignSlots } from "../src/expedition/battle/deployment";
import { moveArmy } from "../src/expedition/battle/movement";
import type { BattleSetup, UnitKind } from "../src/expedition/model";

export function setup(kind: UnitKind = "infantry", count = 40): BattleSetup {
  return {
    roster: Array.from({ length: count }, (_, id) => ({
      id,
      kind,
      wounded: false,
    })),
    enemies: [{ kind: "infantry", count }],
    hero: "warrior",
    terrain: "plains",
    bonuses: { health: 0, damage: 0, income: 0 },
    enemyScale: 0.75,
    seed: 1,
  };
}
describe("V3 individual battle", () => {
  it("uses individual health, removes deaths once and preserves roster IDs", () => {
    const store = new SoldierStore();
    const a = store.add("infantry", 0, 100, 100, { rosterId: 17 });
    const b = store.add("infantry", 0, 110, 100);
    store.hurt(a, 15, 1);
    expect(a.hp).toBe(39);
    expect(b.hp).toBe(b.stats.hp);
    expect(store.hurt(a, 100, 2)).toBe(true);
    expect(store.hurt(a, 100, 3)).toBe(false);
    expect(store.alive[0]).toBe(1);
    expect(a.rosterId).toBe(17);
  });
  it("separates identical positions and does not collide with dead bodies", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("plains");
    const a = store.add("infantry", 0, 100, 100),
      b = store.add("infantry", 1, 100, 100);
    resolveCollisions(store, index, terrain);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeCloseTo(
      a.stats.radius + b.stats.radius,
    );
    store.hurt(b, 100, 0);
    b.x = a.x;
    b.y = a.y;
    const x = a.x;
    resolveCollisions(store, index, terrain);
    expect(a.x).toBe(x);
  });
  it("synchronizes melee damage with the end of the windup", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex();
    const a = store.add("infantry", 0, 100, 100),
      b = store.add("infantry", 1, 100, 87);
    a.target = b.id;
    b.cooldown = 100;
    const combat = new CombatSystem(
      store,
      index,
      new BattleTerrain("plains"),
      "warrior",
    );
    index.rebuild(store.units);
    combat.tick(0);
    combat.tick(0.1);
    expect(b.hp).toBe(b.stats.hp);
    combat.tick(0.25);
    expect(b.hp).toBeLessThan(b.stats.hp);
    expect(
      combat.journal.gameplay.filter((event) => event.type === "damage"),
    ).toHaveLength(1);
  });
  it("requires a run-up for charge and a frontal pike to counter it", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex();
    const rider = store.add("cavalry", 0, 100, 100),
      pike = store.add("spearman", 1, 100, 80);
    rider.chargeDistance = 60;
    pike.brace = { heading: pike.heading, readyAt: 0 };
    pike.cooldown = 100;
    expect(isBracedAgainst(pike, rider)).toBe(true);
    const combat = new CombatSystem(
      store,
      index,
      new BattleTerrain("plains"),
      "warrior",
    );
    index.rebuild(store.units);
    combat.tick(0);
    expect(rider.chargeDistance).toBe(0);
    expect(rider.hp).toBeLessThan(rider.stats.hp);
    rider.x = 100;
    rider.y = 60;
    expect(isBracedAgainst(pike, rider)).toBe(false);
  });
  it("advances rear rows and resolves an individual battle", () => {
    const battle = new BattleEngine(setup());
    const rear = battle.store.units[35];
    const start = rear.y;
    for (let i = 0; i < 100; i++) battle.step();
    expect(rear.y).toBeLessThan(start);
    for (let i = 0; i < 3600 && !battle.result; i++) battle.step();
    expect(battle.result?.reason).not.toBe("timeout");
    expect(battle.result).not.toBeNull();
  });
  it("ends immediately on a soldier wipe even with a living hero", () => {
    const battle = new BattleEngine(setup());
    for (const unit of battle.store.units)
      if (unit.team === 0 && !unit.hero) battle.store.hurt(unit, 1000, 0);
    battle.step();
    expect(battle.result?.reason).toBe("wipe");
    expect(battle.hero.hp).toBeGreaterThan(0);
  });
  it("recenters a depleted squad and pursues a distant survivor without drifting to the map edge", () => {
    const battle = new BattleEngine(setup("infantry", 16));
    const squad = battle.squads[0],
      unit = battle.store.units[squad.members[0]];
    for (const id of squad.members.slice(1))
      battle.store.hurt(battle.store.units[id], 1000, 0);
    assignSlots(squad, battle.store);
    expect(unit.slotX).toBe(0);
    unit.x = 200;
    unit.y = 800;
    squad.x = 200;
    squad.y = 800;
    for (const enemy of battle.store.units.filter((u) => u.team === 1)) {
      enemy.x = 800;
      enemy.y = 200;
    }
    battle.squads[1].x = 800;
    battle.squads[1].y = 200;
    for (let tick = 0; tick < 60; tick++) {
      battle.index.rebuild(battle.store.units);
      moveArmy(
        battle.store,
        battle.squads,
        battle.hero,
        battle.index,
        battle.terrain,
        tick * 0.05,
        0.05,
      );
    }
    expect(unit.x).toBeGreaterThan(230);
    expect(unit.y).toBeLessThan(770);
  });
});

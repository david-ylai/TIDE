import { describe, expect, it } from "vitest";
import { AttackAnimationSystem } from "../src/animation/attack-animation-system";
import { resolvePreparedCombatImpact } from "../src/battle/combat-resolution";
import { createAnimationFixture } from "./helpers/animation-fixture";

describe("Attack impact synchronization", () => {
  it("applies melee damage exactly once at the configured impact tick", () => {
    const engine = createAnimationFixture("phalanx", 20, 20);
    const battle = engine.battle;
    const defender = battle.enemyGroups[0];
    const system = new AttackAnimationSystem();
    const event = system.schedule(
      battle,
      engine.store,
      battle.playerGroups[0],
      defender,
      "spear",
      { damage: 1_000_000, seed: 9, ranged: false }
    )!;
    let impacts = 0;
    const callbacks = {
      release: () => undefined,
      impact: () => {
        impacts += 1;
        resolvePreparedCombatImpact(defender, engine.store, event.damagePayload, battle.simulationTick);
      }
    };

    battle.simulationTick = event.impactTick - 1;
    system.update(battle, engine.store, callbacks);
    expect(defender.aliveCount).toBe(20);
    expect(impacts).toBe(0);
    battle.simulationTick = event.impactTick;
    system.update(battle, engine.store, callbacks);
    expect(defender.aliveCount).toBe(0);
    expect(impacts).toBe(1);
    battle.simulationTick += 1;
    system.update(battle, engine.store, callbacks);
    expect(impacts).toBe(1);
  });
});


import { describe, expect, it } from "vitest";
import { AttackAnimationSystem } from "../src/animation/attack-animation-system";
import { createAnimationFixture } from "./helpers/animation-fixture";

describe("Bow release synchronization", () => {
  it("releases one volley before one delayed impact", () => {
    const engine = createAnimationFixture("archer", 60, 60);
    const battle = engine.battle;
    const system = new AttackAnimationSystem();
    const event = system.schedule(
      battle,
      engine.store,
      battle.playerGroups[0],
      battle.enemyGroups[0],
      "bow",
      { damage: 500, seed: 12, ranged: true }
    )!;
    let releases = 0;
    let impacts = 0;
    const callbacks = {
      release: () => { releases += 1; },
      impact: () => { impacts += 1; }
    };

    expect(event.releaseTick).toBeLessThan(event.impactTick);
    for (let tick = event.actionStartTick; tick <= event.recoveryEndTick + 2; tick += 1) {
      battle.simulationTick = tick;
      system.update(battle, engine.store, callbacks);
      if (tick < event.releaseTick) expect(releases).toBe(0);
      if (tick < event.impactTick) expect(impacts).toBe(0);
    }
    expect(releases).toBe(1);
    expect(impacts).toBe(1);
    expect(event.visualSoldierIds.every(id => engine.store.projectileTriggeredFlags[id] === 1)).toBe(true);
  });
});


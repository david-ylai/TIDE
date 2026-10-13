import { describe, expect, it } from "vitest";
import { createAnimationFixture } from "./helpers/animation-fixture";

describe("Animation pause", () => {
  it("freezes simulation tick, attack phase and damage while paused", () => {
    const engine = createAnimationFixture("swordsman", 40, 40);
    engine.step(1 / 20);
    engine.battle.paused = true;
    const tick = engine.battle.simulationTick;
    const phases = Array.from(engine.store.animationPhases.slice(0, engine.store.createdCount));
    const enemyAlive = engine.battle.enemyGroups[0].aliveCount;
    for (let index = 0; index < 30; index += 1) engine.step(1 / 20);
    expect(engine.battle.simulationTick).toBe(tick);
    expect(Array.from(engine.store.animationPhases.slice(0, engine.store.createdCount))).toEqual(phases);
    expect(engine.battle.enemyGroups[0].aliveCount).toBe(enemyAlive);
  });
});


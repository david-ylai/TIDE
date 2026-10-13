import { describe, expect, it } from "vitest";
import type { BattleState } from "../src/app/game-types";
import { AttackAnimationSystem } from "../src/animation/attack-animation-system";
import { FixedTimestep } from "../src/battle/fixed-timestep";
import { balance } from "../src/data/balance";
import { createAnimationFixture } from "./helpers/animation-fixture";

describe("Animation speed", () => {
  it("finishes sooner at 2x and 4x while resolving one impact", () => {
    const one = runAtSpeed(1);
    const two = runAtSpeed(2);
    const four = runAtSpeed(4);
    expect(two.frames).toBeLessThan(one.frames);
    expect(four.frames).toBeLessThan(two.frames);
    expect([one.impacts, two.impacts, four.impacts]).toEqual([1, 1, 1]);
    const finalTicks = [one.finalTick, two.finalTick, four.finalTick];
    expect(Math.max(...finalTicks) - Math.min(...finalTicks)).toBeLessThanOrEqual(1);
  });
});

function runAtSpeed(speed: BattleState["speed"]): { frames: number; impacts: number; finalTick: number } {
  const engine = createAnimationFixture("swordsman");
  const battle = engine.battle;
  const system = new AttackAnimationSystem();
  const event = system.schedule(
    battle,
    engine.store,
    battle.playerGroups[0],
    battle.enemyGroups[0],
    "sword",
    { damage: 50, seed: 1, ranged: false }
  )!;
  const timestep = new FixedTimestep(1 / balance.simulationHz);
  let impacts = 0;
  let frames = 0;
  while (battle.simulationTick <= event.recoveryEndTick) {
    timestep.consume(1 / 60, speed, () => {
      battle.simulationTick += 1;
      system.update(battle, engine.store, { release: () => undefined, impact: () => { impacts += 1; } });
    });
    frames += 1;
  }
  return { frames, impacts, finalTick: battle.simulationTick };
}

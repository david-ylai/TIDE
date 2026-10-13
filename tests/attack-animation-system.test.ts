import { describe, expect, it } from "vitest";
import { AttackAnimationSystem } from "../src/animation/attack-animation-system";
import { SoldierActionState } from "../src/animation/animation-types";
import { createAnimationFixture } from "./helpers/animation-fixture";

describe("AttackAnimationSystem", () => {
  it("runs sword soldiers through windup, strike, impact and recovery", () => {
    const engine = createAnimationFixture("swordsman");
    const battle = engine.battle;
    const system = new AttackAnimationSystem();
    const event = system.schedule(
      battle,
      engine.store,
      battle.playerGroups[0],
      battle.enemyGroups[0],
      "sword",
      { damage: 100, seed: 3, ranged: false }
    );
    expect(event).not.toBeNull();
    const attack = event!;
    const soldierId = attack.visualSoldierIds[0];
    let impacts = 0;
    const updateAt = (tick: number) => {
      battle.simulationTick = tick;
      system.update(battle, engine.store, { release: () => undefined, impact: () => { impacts += 1; } });
    };

    updateAt(attack.actionStartTick + 2);
    expect(engine.store.actionStates[soldierId]).toBe(SoldierActionState.Windup);
    updateAt(attack.impactTick - 1);
    expect(engine.store.actionStates[soldierId]).toBe(SoldierActionState.Strike);
    expect(impacts).toBe(0);
    updateAt(attack.impactTick);
    expect(impacts).toBe(1);
    updateAt(attack.actionStartTick + Math.ceil(attack.actionDurationTicks * 0.75));
    expect(engine.store.actionStates[soldierId]).toBe(SoldierActionState.Recovery);
    updateAt(attack.recoveryEndTick);
    expect(engine.store.actionStates[soldierId]).toBe(SoldierActionState.Ready);
    expect(impacts).toBe(1);
  });
});


import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/battle/battle-engine";
import { createDefaultCampaign } from "../src/app/game-state";
import { stages } from "../src/data/stages";

describe("Deterministic battle", () => {
  it("same seed creates same initial soldier positions", () => {
    const a = createDefaultCampaign(123);
    const b = createDefaultCampaign(123);
    a.armyRoster = { swordsman: 40, phalanx: 10, archer: 8 };
    b.armyRoster = { swordsman: 40, phalanx: 10, archer: 8 };
    const battleA = new BattleEngine(a, stages[1], "standard");
    const battleB = new BattleEngine(b, stages[1], "standard");
    expect(Array.from(battleA.store.positionsX.slice(0, 20))).toEqual(Array.from(battleB.store.positionsX.slice(0, 20)));
    expect(Array.from(battleA.store.positionsY.slice(0, 20))).toEqual(Array.from(battleB.store.positionsY.slice(0, 20)));
  });
});

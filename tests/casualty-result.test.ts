import { describe, expect, it } from "vitest";
import { createArmyGroup } from "../src/army/army-group";
import { buildTroopBattleResults } from "../src/battle/battle-result";

describe("Per-troop casualty results", () => {
  it("calculates mixed troop casualties independently", () => {
    const groups = [
      createArmyGroup(1, "player", "swordsman", 10, 0, 0, "standard"),
      createArmyGroup(2, "player", "phalanx", 5, 0, 0, "standard"),
      createArmyGroup(3, "player", "archer", 4, 0, 0, "standard")
    ];
    groups[0].aliveCount = 7;
    groups[1].aliveCount = 0;
    groups[2].aliveCount = 4;
    const result = buildTroopBattleResults({ swordsman: 10, phalanx: 5, archer: 4 }, groups);
    expect(result.swordsman.casualties).toBe(3);
    expect(result.phalanx.permanentDeaths).toBe(0);
    expect(result.phalanx.wounded).toBe(5);
    expect(result.archer.casualties).toBe(0);
  });

  it("treats every casualty as wounded and restores the full opening count", () => {
    const group = createArmyGroup(1, "player", "swordsman", 24, 0, 0, "standard");
    group.aliveCount = 0;
    const result = buildTroopBattleResults({ swordsman: 24, phalanx: 0, archer: 0 }, [group]).swordsman;
    expect(result.wounded).toBe(result.casualties);
    expect(result.permanentDeaths).toBe(0);
    expect(result.recoveredWounded).toBe(24);
    expect(result.postBattleCount).toBe(result.openingCount);
  });

  it("handles zero casualties without adding soldiers", () => {
    const group = createArmyGroup(1, "player", "archer", 12, 0, 0, "standard");
    const result = buildTroopBattleResults({ swordsman: 0, phalanx: 0, archer: 12 }, [group]).archer;
    expect(result).toMatchObject({ casualties: 0, wounded: 0, permanentDeaths: 0, postBattleCount: 12 });
  });

  it("clamps inconsistent surviving input so counts never become negative or grow", () => {
    const group = createArmyGroup(1, "player", "swordsman", 10, 0, 0, "standard");
    group.aliveCount = 99;
    const result = buildTroopBattleResults({ swordsman: 10, phalanx: 0, archer: 0 }, [group]).swordsman;
    expect(result.survivingCount).toBe(10);
    expect(result.postBattleCount).toBe(10);
    expect(Object.values(result).filter(value => typeof value === "number").every(value => value >= 0)).toBe(true);
  });
});

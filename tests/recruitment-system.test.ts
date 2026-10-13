import { describe, expect, it } from "vitest";
import { recruit } from "../src/army/recruitment-system";
import type { ArmyRoster } from "../src/app/game-types";

describe("Recruitment", () => {
  it.each([1, 10, 50, 100] as const)("supports the x%s recruit amount", amount => {
    const roster: ArmyRoster = { swordsman: 0, phalanx: 0, archer: 0 };
    const result = recruit(roster, 10000, "swordsman", amount);
    expect(result.purchased).toBe(amount);
    expect(result.rosterAfter.swordsman).toBe(amount);
  });

  it("supports batch recruit amounts", () => {
    const roster: ArmyRoster = { swordsman: 0, phalanx: 0, archer: 0 };
    const result = recruit(roster, 1000, "swordsman", 100);
    expect(result.purchased).toBe(100);
    expect(roster.swordsman).toBe(0);
    expect(result.rosterAfter.swordsman).toBe(100);
    expect(result.goldAfter).toBe(0);
  });

  it("max recruit does not overspend", () => {
    const roster: ArmyRoster = { swordsman: 0, phalanx: 0, archer: 0 };
    const result = recruit(roster, 99, "swordsman", "max");
    expect(result.purchased).toBe(9);
    expect(result.goldAfter).toBe(9);
    expect(result.rosterAfter.swordsman).toBe(9);
  });

  it("limits a batch when gold is insufficient and never creates negative gold", () => {
    const roster: ArmyRoster = { swordsman: 2, phalanx: 0, archer: 0 };
    const result = recruit(roster, 35, "phalanx", 100);
    expect(result.purchased).toBe(1);
    expect(result.rosterAfter.phalanx).toBe(1);
    expect(result.goldAfter).toBe(10);
    expect(result.goldAfter).toBeGreaterThanOrEqual(0);
  });

  it("has no fixed population cap", () => {
    const roster: ArmyRoster = { swordsman: 20000, phalanx: 0, archer: 0 };
    const result = recruit(roster, 1000000, "swordsman", 100);
    expect(result.rosterAfter.swordsman).toBe(20100);
  });
});

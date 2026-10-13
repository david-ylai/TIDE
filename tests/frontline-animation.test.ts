import { describe, expect, it } from "vitest";
import { createArmyGroup } from "../src/army/army-group";
import { FrontlineSystem } from "../src/army/frontline-system";
import { SoldierStore } from "../src/army/soldier-store";

describe("Frontline animation grading", () => {
  it("selects capped melee attackers only from the actual front rows", () => {
    const store = new SoldierStore(120);
    const group = createArmyGroup(1, "player", "swordsman", 120, 600, 700, "standard");
    store.createBatch(1, 0, "player", 120, 600, 700, Array.from({ length: 120 }, (_, id) => ({
      x: (id % 20) * 8,
      y: id < 80 ? 0 : 70
    })));
    const frontline = new FrontlineSystem();
    expect(frontline.refresh(group, store)).toBe(80);
    const selected = frontline.selectVisualAttackers(group, store, "low");
    expect(selected.length).toBeGreaterThan(0);
    expect(selected.length).toBeLessThanOrEqual(36);
    expect(selected.every(id => store.frontlineFlags[id] === 1)).toBe(true);
    expect(store.frontlineFlags[100]).toBe(0);
  });
});


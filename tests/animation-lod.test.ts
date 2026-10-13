import { describe, expect, it } from "vitest";
import { getWeaponPose } from "../src/animation/weapon-pose-calculator";
import { selectLod, selectSoldierLod } from "../src/rendering/lod-controller";

describe("Animation LOD", () => {
  it("changes visual detail by quality without removing weapon phase semantics", () => {
    expect(selectLod(1600, "low")).toBe(4);
    expect(selectLod(1600, "medium")).toBe(3);
    expect(selectLod(1600, "high")).toBe(2);
    expect(selectSoldierLod(2, "high", true)).toBe(1);
    expect(selectSoldierLod(2, "high", false)).toBe(2);
    expect(selectSoldierLod(3, "medium", true)).toBe(1);
    expect(selectSoldierLod(3, "low", true)).toBe(3);
    for (const lod of [0, 1, 2, 3, 4] as const) {
      const retracted = getWeaponPose("spear", 0.22, 1, lod, "medium");
      const thrust = getWeaponPose("spear", 0.43, 1, lod, "medium");
      expect(thrust.weaponTipY).toBeLessThan(retracted.weaponTipY);
      const drawn = getWeaponPose("bow", 0.58, 1, lod, "medium");
      const released = getWeaponPose("bow", 0.7, 1, lod, "medium");
      expect(drawn.bowDraw).toBeGreaterThan(released.bowDraw);
    }
  });
});

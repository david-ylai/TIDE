import { describe, expect, it } from "vitest";
import { unitVisuals } from "../src/data/unit-visuals";
import { ProceduralUnitRenderer } from "../src/rendering/procedural-unit-renderer";
import { UNIT_ANIMATION_STATES, UNIT_LOD_LEVELS } from "../src/rendering/unit-visual-definition";

describe("Unit visual definitions", () => {
  it("defines every animation state and LOD for every troop", () => {
    expect(unitVisuals.map(visual => visual.troopTypeId)).toEqual(["swordsman", "phalanx", "archer"]);
    for (const visual of unitVisuals) {
      expect(visual.supportedStates).toEqual(UNIT_ANIMATION_STATES);
      for (const lod of UNIT_LOD_LEVELS) expect(visual.lods[lod]).toBeDefined();
    }
  });

  it("procedurally renders every troop, state and LOD without image assets", () => {
    const operations: string[] = [];
    const ctx = createContext(operations);
    const renderer = new ProceduralUnitRenderer();
    for (const visual of unitVisuals) {
      for (const state of UNIT_ANIMATION_STATES) {
        for (const lod of UNIT_LOD_LEVELS) renderer.render(ctx, visual, 50, 50, "player", state, lod, 0.4);
      }
    }
    expect(operations.length).toBeGreaterThan(100);
  });
});

function createContext(operations: string[]): CanvasRenderingContext2D {
  const values: Record<PropertyKey, unknown> = {};
  return new Proxy(values, {
    get(target, property) {
      if (Reflect.has(target, property)) return Reflect.get(target, property);
      return () => operations.push(String(property));
    },
    set(target, property, value) {
      return Reflect.set(target, property, value);
    }
  }) as unknown as CanvasRenderingContext2D;
}

import { describe, it, expect, vi } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { regimentBattle } from "./fixtures/regiment-battle";
import type { BattleSetup } from "../src/expedition/model";
import { referenceCollisions } from "./fixtures/reference-collision";
import { resolveCollisions } from "../src/expedition/battle/collision";

const strategy = vi.hoisted(() => ({ reference: false }));
vi.mock("../src/expedition/battle/collision", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../src/expedition/battle/collision")>();
  const { referenceCollisions } =
    await import("./fixtures/reference-collision");
  return {
    resolveCollisions: (...args: Parameters<typeof actual.resolveCollisions>) => {
      if (!strategy.reference) return actual.resolveCollisions(...args);
      const [store, index, terrain, opposingContactScale = 1] = args;
      if (opposingContactScale !== 1)
        throw new Error("This reference verifies legacy opposing contact only");
      return referenceCollisions(store, index, terrain);
    },
  };
});
const canonical = (value: unknown) =>
  JSON.stringify(value, (key, v) =>
    key === "sessionId" || key === "eventId" ? undefined : v,
  );
const snapshot = (b: BattleEngine) =>
  canonical({
    units: b.store.units,
    squads: b.squads,
    commands: [...b.regimentalFormation.commands],
    alive: b.store.alive,
    dead: b.store.dead,
    events: b.events.gameplay,
    impacts: b.combat.impacts,
    result: b.result,
  });

describe("Collision optimization preserves ordered physics", () => {
  it("keeps highland segment projection even when the new endpoint is free", () => {
    const setup = {
      ...regimentBattle(
        [{ kind: "infantry", count: 2 }],
        [{ kind: "infantry", count: 2 }],
        "highland",
      ),
      highlandId: "narrow-rear" as const,
    };
    const a = new BattleEngine(structuredClone(setup)),
      b = new BattleEngine(structuredClone(setup));
    for (const engine of [a, b]) {
      const chosen = [
        engine.store.units.find((u) => u.team === 0 && !u.hero)!,
        engine.store.units.find((u) => u.team === 1)!,
      ];
      for (const u of engine.store.units)
        if (!chosen.includes(u)) engine.store.hurt(u, 1e6, 0);
      for (const u of chosen)
        Object.assign(u, { prevX: 850, prevY: 570, x: 850, y: 520 });
      expect(
        chosen.every((u) => engine.terrain.isFree(u, u.stats.radius)),
      ).toBe(true);
    }
    strategy.reference = false;
    resolveCollisions(a.store, a.index, a.terrain);
    referenceCollisions(b.store, b.index, b.terrain);
    expect(snapshot(a)).toBe(snapshot(b));
    for (const u of a.store.units.filter((u) => u.hp > 0)) {
      expect(
        a.terrain.canMove({ x: u.prevX, y: u.prevY }, u, u.stats.radius),
      ).toBe(true);
      expect(a.terrain.elevation(u)).toBe(0);
    }
  });
  it.each(["plains", "bridge", "swamp", "forest"] as BattleSetup["terrain"][])(
    "%s has identical movement, damage, casualties and result at every fixed step",
    (terrain) => {
      const groups = [
        { kind: "infantry", count: 16 },
        { kind: "spearman", count: 16 },
        { kind: "archer", count: 8 },
        { kind: "cavalry", count: 8 },
      ] as const;
      const setup = regimentBattle([...groups], [...groups], terrain);
      const optimized = new BattleEngine(structuredClone(setup)),
        reference = new BattleEngine(structuredClone(setup));
      try {
        for (let tick = 0; tick < 240 && !reference.result; tick++) {
          strategy.reference = false;
          optimized.step();
          strategy.reference = true;
          reference.step();
          expect(snapshot(optimized)).toBe(snapshot(reference));
        }
      } finally {
        strategy.reference = false;
      }
    },
  );
  it.each(["plains", "bridge", "highland"] as const)(
    "retains coincident-body, boundary, radius-change and rebuild behavior on %s",
    (terrain) => {
      const setup = {
        ...regimentBattle(
          [{ kind: "infantry", count: 8 }],
          [{ kind: "cavalry", count: 8 }],
          terrain,
        ),
        highlandId:
          terrain === "highland" ? ("narrow-rear" as const) : undefined,
      };
      const a = new BattleEngine(structuredClone(setup)),
        b = new BattleEngine(structuredClone(setup));
      for (const engine of [a, b])
        for (const [i, u] of engine.store.units.entries()) {
          const x =
            terrain === "plains" ? 15 : terrain === "bridge" ? 850 : 850;
          const y =
            terrain === "highland" ? 300 : terrain === "bridge" ? 750 : 15;
          u.x = x;
          u.y = y;
          u.prevX = x;
          u.prevY = y;
          if (i % 3 === 0) u.stats.radius += 2;
        }
      const rebuild = vi.spyOn(a.index, "rebuild");
      for (let iteration = 0; iteration < 4; iteration++) {
        strategy.reference = false;
        resolveCollisions(a.store, a.index, a.terrain);
        referenceCollisions(b.store, b.index, b.terrain);
        expect(snapshot(a)).toBe(snapshot(b));
        if (iteration === 0)
          expect(rebuild.mock.calls.length).toBeGreaterThan(1);
        for (const engine of [a, b]) {
          if (iteration === 1)
            engine.store.hurt(engine.store.units[1], 1e6, engine.time);
          engine.store.units[0].stats.radius += 0.25;
        }
      }
    },
  );
});

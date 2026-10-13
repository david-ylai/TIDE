import { expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import type { BattleSetup, UnitKind } from "../src/expedition/model";

it("audits 1000 vs 1000 without reducing simulated soldiers", () => {
  const kinds: UnitKind[] = ["infantry", "spearman", "archer", "cavalry"];
  const setup: BattleSetup = {
    roster: Array.from({ length: 1000 }, (_, id) => ({
      id,
      kind: kinds[id % 4],
      wounded: false,
    })),
    enemies: kinds.map((kind) => ({ kind, count: 250 })),
    hero: "warrior",
    terrain: "plains",
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
    seed: 1,
  };
  const battle = new BattleEngine(setup),
    times: number[] = [];
  for (let tick = 0; tick < 400; tick++) {
    const start = performance.now();
    battle.step();
    times.push(performance.now() - start);
    expect(battle.store.units.length).toBe(2001);
  }
  times.sort((a, b) => a - b);
  console.info(
    "V3 1000v1000 simulation",
    JSON.stringify({
      meanMs: times.reduce((a, b) => a + b, 0) / times.length,
      p95Ms: times[Math.floor(times.length * 0.95)],
      live: battle.store.alive,
      dead: battle.store.dead,
    }),
  );
  expect(battle.store.alive[0] + battle.store.dead[0]).toBe(1000);
  expect(battle.store.alive[1] + battle.store.dead[1]).toBe(1000);
  expect(
    battle.store.units.every((u) => Number.isFinite(u.x + u.y + u.hp)),
  ).toBe(true);
}, 60000);

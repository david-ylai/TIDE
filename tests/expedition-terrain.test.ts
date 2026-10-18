import { describe, expect, it } from "vitest";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { BattleEngine } from "../src/expedition/battle/engine";
import { troops } from "../src/expedition/data/balance";
import type { BattleSetup, UnitKind } from "../src/expedition/model";

describe("V3 spatial terrain and deployment", () => {
  it("applies terrain only inside its regions", () => {
    const swamp = new BattleTerrain("swamp");
    expect(swamp.sample(480, 550).speed).toBe(0.52);
    expect(swamp.sample(480, 550).charge).toBe(false);
    expect(swamp.sample(480, 900).speed).toBe(1);
    expect(new BattleTerrain("forest").sample(200, 500).range).toBe(0.6);
    expect(new BattleTerrain("highland").sample(300, 700).rangeBonus).toBe(160);
    expect(new BattleTerrain("highland").sample(480, 700).range).toBe(1);
  });
  it("routes toward the bridge opening and keeps soldiers outside rock", () => {
    const t = new BattleTerrain("bridge"),
      store = new SoldierStore();
    const approach = t.waypoint({ x: 200, y: 700 }, { x: 200, y: 400 });
    expect(approach).toEqual({ x: 409, y: 649 });
    expect(t.isFree(approach, 6)).toBe(true);
    const u = store.add("infantry", 0, 200, 610);
    t.constrain(u);
    expect(u.y).toBeGreaterThanOrEqual(635 + u.stats.radius);
  });
  it("deploys 1000 vs 1000 on-screen, with archers behind the melee front", () => {
    const kinds: UnitKind[] = ["infantry", "spearman", "archer", "cavalry"];
    const config: BattleSetup = {
      roster: Array.from({ length: 1000 }, (_, id) => ({
        id,
        kind: kinds[id % 4],
        wounded: false,
      })),
      enemies: kinds.map((kind) => ({ kind, count: 250 })),
      hero: "mage",
      terrain: "plains",
      enemyScale: 1,
      bonuses: { health: 0, damage: 0, income: 0 },
      seed: 1,
    };
    const battle = new BattleEngine(config);
    expect(battle.store.alive).toEqual([1000, 1000]);
    for (const u of battle.store.units) {
      expect(u.y).toBeGreaterThan(0);
      expect(u.y).toBeLessThan(1120);
    }
    const archer = battle.store.units.find(
      (u) => u.team === 0 && u.kind === "archer",
    )!;
    expect(archer.y - battle.store.units[0].y).toBeGreaterThan(90);
    expect(troops.archer.range).toBeGreaterThan(90);
  });
  it("keeps walking when swamp movement per tick is below a pixel", () => {
    const config: BattleSetup = {
      roster: [{ id: 0, kind: "infantry", wounded: false }],
      enemies: [{ kind: "archer", count: 1 }],
      hero: "ranger",
      terrain: "swamp",
      enemyScale: 1,
      bonuses: { health: 0, damage: 0, income: 0 },
      seed: 1,
    };
    const battle = new BattleEngine(config),
      unit = battle.store.units[0];
    const startY = unit.y;
    for (let i = 0; i < 20; i++) battle.step();
    expect(unit.y).toBeLessThan(startY - 5);
  });
});

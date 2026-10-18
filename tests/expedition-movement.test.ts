import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { settleMotion } from "../src/expedition/battle/motion";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { steerAroundAllies } from "../src/expedition/battle/steering";
import { battlefields } from "../src/expedition/data/battlefields";
import type { BattleSetup } from "../src/expedition/model";

const mixedBattle = (): BattleSetup => ({
  roster: Array.from({ length: 200 }, (_, id) => ({
    id,
    kind:
      id < 96
        ? "infantry"
        : id < 128
          ? "spearman"
          : id < 168
            ? "archer"
            : "cavalry",
    wounded: false,
  })),
  enemies: [
    { kind: "infantry", count: 80 },
    { kind: "spearman", count: 32 },
    { kind: "archer", count: 64 },
  ],
  hero: "warrior",
  terrain: "plains",
  bonuses: { health: 0, damage: 0, income: 0 },
  enemyScale: 1,
  seed: 1,
});

describe("V3 moving backline and stable motion", () => {
  it("preserves the archived small-world open-ground steering rule", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("plains"),
      unit = store.add("infantry", 0, 480, 600),
      goal = { x: 480, y: 500 };
    store.add("infantry", 0, 480, 585);
    unit.stuck = {
      x: unit.x,
      y: unit.y,
      since: 0,
      retryAt: 1,
      attempts: B.stuckMaxAttempts,
      goal,
    };
    index.rebuild(store.units);
    expect(steerAroundAllies(unit, goal, index, terrain, 1, false)).not.toEqual(
      goal,
    );
  });
  it.each(["plains", "swamp"] as const)(
    "%s: an exhausted local queue uses a clear one-tick step without ignoring body clearance",
    (kind) => {
      const store = new SoldierStore(),
        index = new SpatialIndex(),
        terrain = new BattleTerrain(kind, battlefields.expedition),
        unit = store.add("infantry", 0, 480, 600),
        lead = store.add("infantry", 0, 480, 585),
        goal = { x: 480, y: 500 };
      index.rebuild(store.units);
      expect(
        steerAroundAllies(unit, goal, index, terrain, 0, false),
      ).not.toEqual(goal);
      unit.avoidance = undefined;
      unit.stuck = {
        x: unit.x,
        y: unit.y,
        since: 0,
        retryAt: 1,
        attempts: B.stuckMaxAttempts,
        goal,
      };
      expect(steerAroundAllies(unit, goal, index, terrain, 1, false)).toEqual(
        goal,
      );
      expect(unit.y - unit.stats.speed / B.hz - lead.y).toBeGreaterThan(
        unit.stats.radius + lead.stats.radius,
      );
      expect(unit.x).toBe(480);
      expect(unit.y).toBe(600);
    },
  );
  it("follows a same-speed moving rank without repeatedly swerving sideways", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("plains");
    const rear = store.add("infantry", 0, 480, 600),
      lead = store.add("infantry", 0, 480, 585);
    lead.moving = true;
    lead.heading = 0;
    index.rebuild(store.units);
    const goal = { x: 480, y: 500 };
    expect(steerAroundAllies(rear, goal, index, terrain, 0)).toEqual(goal);
    expect(rear.avoidance).toBeUndefined();
  });
  it("waits at a blocked route before retrying instead of switching direction every frame", () => {
    const store = new SoldierStore(),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("plains");
    const unit = store.add("infantry", 0, 480, 600);
    unit.avoidance = {
      destination: { x: 480, y: 600 },
      until: B.steeringRetry,
      hold: true,
    };
    for (const time of [0, 0.05, 0.1, 0.15])
      expect(
        steerAroundAllies(unit, { x: 480, y: 400 }, index, terrain, time),
      ).toBe(unit);
    expect(
      steerAroundAllies(unit, { x: 480, y: 400 }, index, terrain, 0.25),
    ).toEqual({ x: 480, y: 400 });
  });
  it("raids real moving archers behind a fighting infantry screen", () => {
    const battle = new BattleEngine(mixedBattle());
    const attackers = new Set<number>();
    const riders = battle.store.units.filter(
      (u) => u.team === 0 && u.kind === "cavalry",
    );
    const archers = battle.store.units.filter(
      (u) => u.team === 1 && u.kind === "archer",
    );
    const start = archers.map((u) => u.y);
    for (let i = 0; i < B.hz * 20 && !battle.result; i++) {
      battle.step();
      for (const u of riders)
        if (
          u.attackAt >= 0 &&
          battle.store.units[u.attackTarget]?.kind === "archer"
        )
          attackers.add(u.id);
    }
    expect(archers.some((u, i) => Math.abs(u.y - start[i]) > 20)).toBe(true);
    expect(
      attackers.size,
      JSON.stringify(
        riders.map((u) => ({
          x: u.x,
          y: u.y,
          hp: u.hp,
          raid: u.raid,
          target: u.target,
        })),
      ),
    ).toBeGreaterThanOrEqual(8);
  });
  it("a blocked lead rider does not freeze the entire cavalry squad", () => {
    const battle = new BattleEngine(mixedBattle());
    const riders = battle.store.units
      .filter((u) => u.team === 0 && u.kind === "cavalry")
      .slice(0, 16);
    riders[0].stats.speed = 0;
    const y = riders[1].y;
    for (let i = 0; i < B.hz * 3; i++) battle.step();
    expect(riders.slice(1).some((u) => u.y < y - 80)).toBe(true);
  });
  it("does not turn or accumulate a charge from subpixel collision corrections", () => {
    const store = new SoldierStore();
    const unit = store.add("cavalry", 0, 480, 700);
    unit.heading = 0;
    const terrain = new BattleTerrain("plains");
    for (let i = 0; i < 100; i++) {
      unit.prevX = unit.x;
      unit.prevY = unit.y;
      unit.x += i % 2 ? 0.1 : -0.1;
      unit.moving = true;
      settleMotion(store.units, terrain, 1 / B.hz);
      expect(unit.moving).toBe(false);
      expect(unit.heading).toBe(0);
    }
    expect(unit.chargeDistance).toBe(0);
  });
  it("keeps contact soldiers facing a living target instead of changing it every think tick", () => {
    const battle = new BattleEngine(mixedBattle());
    const unit = battle.store.units[0];
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    unit.x = enemy.x;
    unit.y = enemy.y + 18;
    enemy.stats.damage = 0;
    enemy.hp = enemy.stats.hp = 10000;
    unit.target = enemy.id;
    unit.stats.damage = 0;
    let swaps = 0;
    for (let i = 0; i < 40; i++) {
      const before = unit.target;
      battle.step();
      if (unit.target !== before) swaps++;
    }
    expect(swaps).toBeLessThanOrEqual(1);
  });
  it("attacks a blocking front soldier instead of remaining locked on an unreachable back target", () => {
    const battle = new BattleEngine(mixedBattle());
    const unit = battle.store.units[0];
    const enemies = battle.store.units.filter((u) => u.team === 1);
    const front = enemies[0],
      distant = enemies[1];
    unit.x = 480;
    unit.y = 600;
    front.x = 480;
    front.y = 582;
    distant.x = 480;
    distant.y = 510;
    unit.target = distant.id;
    unit.thinkAt = 0;
    battle.step();
    expect(unit.target).toBe(front.id);
  });
});

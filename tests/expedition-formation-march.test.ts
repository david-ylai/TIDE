import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { assignSlots } from "../src/expedition/battle/formation-slots";
import { recoverBlockedMovement } from "../src/expedition/battle/movement-recovery";
import { settleMotion } from "../src/expedition/battle/motion";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { formations } from "../src/expedition/data/formations";
import type {
  BattleSetup,
  FormationId,
  TerrainKind,
} from "../src/expedition/model";

function setup(count = 16, terrain: TerrainKind = "plains"): BattleSetup {
  return {
    roster: Array.from({ length: count }, (_, id) => ({
      id,
      kind: "infantry",
      wounded: false,
    })),
    enemies: [{ kind: "infantry", count: 1 }],
    hero: "warrior",
    terrain,
    seed: 1,
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
  };
}
function marching(count = 16): BattleEngine {
  const battle = new BattleEngine(setup(count));
  const enemy = battle.store.units.find((u) => u.team === 1)!;
  enemy.y = 40;
  enemy.x = B.width / 2;
  enemy.stats.speed = 0;
  enemy.attackAt = 10000;
  for (const u of battle.store.units) u.cooldown = Infinity;
  return battle;
}

describe("Step 3 stable ranks and vacancy inheritance", () => {
  it("lets an out-of-range rear archer close up while the reachable archers keep firing positions", () => {
    const battle = new BattleEngine({
      ...setup(),
      roster: setup().roster.map((u) => ({ ...u, kind: "archer" })),
    });
    const enemy = battle.store.units.find((u) => u.team === 1)!;
    enemy.x = 480;
    enemy.y = 560;
    enemy.stats.speed = 0;
    enemy.attackAt = 10000;
    for (const u of battle.store.units) u.cooldown = Infinity;
    const archers = battle.store.units.filter((u) => u.team === 0 && !u.hero);
    const rear = archers[12],
      start = rear.y,
      firingY = archers[0].y;
    for (let tick = 0; tick < 40; tick++) battle.step();
    expect(rear.y).toBeLessThan(start - 15);
    expect(Math.abs(archers[0].y - firingY)).toBeLessThan(1);
    expect(battle.formation.anchors[0].y).toBeLessThan(B.formationFrontY - 15);
  });
  it("begins filling an accessible front vacancy within two seconds without moving surviving front slots", () => {
    const battle = marching();
    const squad = battle.squads[0];
    const front = battle.store.require(squad.members[0]);
    const rear = battle.store.require(squad.members[4]);
    const startY = rear.y;
    const retained = squad.members.slice(1, 4).map((id) => ({
      id,
      x: battle.store.require(id).slotX,
      y: battle.store.require(id).slotY,
    }));
    expect(battle.terrain.isFree(front, rear.stats.radius)).toBe(true);
    battle.store.hurt(front, 1000, 0);
    for (let tick = 0; tick < B.hz * 2; tick++) battle.step();
    expect(rear.slotIndex).toBe(0);
    expect(rear.y).toBeLessThan(startY - 15);
    for (const p of retained)
      expect({
        x: battle.store.require(p.id).slotX,
        y: battle.store.require(p.id).slotY,
      }).toEqual({ x: p.x, y: p.y });
    expect(battle.store.units).toHaveLength(18);
  });
  it("keeps engaged front slots and assigns a nearby unengaged rear soldier by distance then stable ID", () => {
    const battle = marching();
    const squad = battle.squads[0],
      front = battle.store.require(squad.members[1]);
    front.attackAt = 10000;
    const before = { x: front.slotX, y: front.slotY, index: front.slotIndex };
    battle.store.hurt(battle.store.require(squad.members[0]), 1000, 0);
    assignSlots(squad, battle.store);
    expect({ x: front.slotX, y: front.slotY, index: front.slotIndex }).toEqual(
      before,
    );
    const slots = squad.members
      .map((id) => battle.store.require(id))
      .filter((u) => u.hp > 0)
      .map((u) => u.slotIndex);
    expect(new Set(slots).size).toBe(slots.length);
    const assignments = squad.members.map(
      (id) => battle.store.require(id).slotIndex,
    );
    for (let i = 0; i < 10; i++) assignSlots(squad, battle.store);
    expect(
      squad.members.map((id) => battle.store.require(id).slotIndex),
    ).toEqual(assignments);
  });
  it("a stationary first infantry soldier does not stop the other reachable members", () => {
    const battle = marching(),
      units = battle.store.units.filter((u) => u.team === 0 && !u.hero);
    units[0].stats.speed = 0;
    const before = units.map((u) => u.y);
    for (let tick = 0; tick < 50; tick++) battle.step();
    expect(
      units.slice(1).filter((u, i) => u.y < before[i + 1] - 40).length,
    ).toBeGreaterThanOrEqual(10);
  });
  it("marches straight without alternating avoidance when no enemy or obstruction is nearby", () => {
    const battle = marching(100),
      units = battle.store.units.filter((u) => u.team === 0 && !u.hero);
    const before = units.map((u) => ({ x: u.x, y: u.y }));
    for (let tick = 0; tick < 40; tick++) battle.step();
    expect(
      Math.max(...units.map((u, i) => Math.abs(u.x - before[i].x))),
    ).toBeLessThan(1);
    expect(units.every((u, i) => u.y < before[i].y - 50)).toBe(true);
    expect(units.every((u) => !u.avoidance)).toBe(true);
  });
});

describe("Step 3 formation geometry and gradual switching", () => {
  const mixed = (): BattleSetup => ({
    ...setup(192),
    roster: Array.from({ length: 192 }, (_, id) => ({
      id,
      kind:
        id < 64
          ? "infantry"
          : id < 112
            ? "spearman"
            : id < 160
              ? "archer"
              : "cavalry",
      wounded: false,
    })),
  });
  it.each(Object.keys(formations) as FormationId[])(
    "%s limits main width and preserves every person's stats",
    (id) => {
      const battle = new BattleEngine({ ...mixed(), formation: id });
      const main = battle.store.units.filter(
        (u) => u.team === 0 && !u.hero && u.kind !== "cavalry",
      );
      expect(
        Math.max(...main.map((u) => u.x)) - Math.min(...main.map((u) => u.x)),
      ).toBeLessThanOrEqual(B.width * formations[id].widthRatio);
      expect(battle.store.alive[0]).toBe(192);
      const normal = new BattleEngine(mixed());
      for (const unit of main)
        expect(unit.stats).toEqual(
          normal.store.units.find(
            (u) => u.team === 0 && !u.hero && u.rosterId === unit.rosterId,
          )!.stats,
        );
    },
  );
  it("three formations produce distinct arrangements with archers behind the melee ranks", () => {
    const geometry = Object.keys(formations).map((id) => {
      const b = new BattleEngine({ ...mixed(), formation: id as FormationId });
      const main = b.store.units.filter((u) => u.team === 0 && !u.hero);
      expect(
        Math.min(...main.filter((u) => u.kind === "archer").map((u) => u.y)),
      ).toBeGreaterThan(
        Math.max(...main.filter((u) => u.kind === "spearman").map((u) => u.y)),
      );
      return b.squads
        .filter((s) => s.team === 0)
        .map((s) => [s.kind, s.x, s.y]);
    });
    expect(new Set(geometry.map((v) => JSON.stringify(v))).size).toBe(3);
  });
  it("switches without teleporting, resetting combat timers, changing counts or recreating a session", () => {
    const battle = new BattleEngine(mixed());
    const before = battle.store.units.map((u) => ({
      id: u.id,
      x: u.x,
      y: u.y,
      attackAt: u.attackAt,
      cooldown: u.cooldown,
      target: u.target,
    }));
    const session = battle.sessionId;
    expect(battle.setFormation("archerGuard")).toBe(true);
    expect(
      battle.store.units.map((u) => ({
        id: u.id,
        x: u.x,
        y: u.y,
        attackAt: u.attackAt,
        cooldown: u.cooldown,
        target: u.target,
      })),
    ).toEqual(before);
    for (let tick = 0; tick < 20; tick++) {
      const positions = battle.store.units.map((u) => ({ x: u.x, y: u.y }));
      battle.step();
      expect(
        Math.max(
          ...battle.store.units.map((u, i) =>
            Math.hypot(u.x - positions[i].x, u.y - positions[i].y),
          ),
        ),
      ).toBeLessThan(15);
    }
    expect(battle.sessionId).toBe(session);
    expect(battle.store.units.map((u) => u.id)).toEqual(
      before.map((u) => u.id),
    );
    expect(battle.squads.some((s) => s.team === 0 && s.pendingHome)).toBe(true);
  });
  it("keeps a contact squad's front engaged while its unengaged backline reforms", () => {
    const battle = new BattleEngine(mixed());
    const front = battle.squads[0],
      home = { ...front.home! };
    for (const uid of front.members) battle.store.require(uid).attackAt = 10000;
    battle.setFormation("shieldWall");
    for (let tick = 0; tick < 10; tick++) battle.step();
    expect(front.home).toEqual(home);
    expect(
      battle.squads.some(
        (s) =>
          s.kind === "archer" && s.team === 0 && s.home!.x !== s.pendingHome?.x,
      ),
    ).toBe(true);
  });
  it("hero escort ignores a distant fast cavalry wing", () => {
    const battle = new BattleEngine(mixed());
    const riders = battle.store.units.filter(
      (u) => u.team === 0 && u.kind === "cavalry",
    );
    for (const u of riders) {
      u.x = 100;
      u.y = 100;
    }
    const before = battle.hero.y;
    for (let tick = 0; tick < 20; tick++) battle.step();
    expect(battle.hero.y).toBeGreaterThan(before - battle.hero.stats.speed - 5);
    expect(battle.hero.y).toBeGreaterThan(550);
  });
});

describe("Step 3 bounded recovery and resolved motion", () => {
  it("physical blockers take priority even when a retained target is just inside the hysteresis band", () => {
    const battle = new BattleEngine({
      ...setup(16),
      enemies: [{ kind: "infantry", count: 2 }],
    });
    const unit = battle.store.units[0],
      enemies = battle.store.units.filter((u) => u.team === 1);
    unit.x = 480;
    unit.y = 600;
    enemies[0].x = 480;
    enemies[0].y = 589;
    enemies[1].x = 480;
    enemies[1].y = 575;
    unit.target = enemies[1].id;
    unit.thinkAt = 0;
    battle.step();
    expect(unit.target).toBe(enemies[0].id);
  });
  it("waits 1.5 seconds, limits recovery attempts, and resets after actual progress", () => {
    const store = new SoldierStore(),
      unit = store.add("infantry", 0, 480, 700),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("plains");
    const goal = { x: 480, y: 600 };
    index.rebuild(store.units);
    expect(recoverBlockedMovement(unit, goal, index, terrain, 0)).toBe(false);
    expect(recoverBlockedMovement(unit, goal, index, terrain, 1.4)).toBe(false);
    expect(recoverBlockedMovement(unit, goal, index, terrain, 1.5)).toBe(true);
    for (let i = 2; i < 10; i++)
      recoverBlockedMovement(unit, goal, index, terrain, i);
    expect(unit.stuck?.attempts).toBe(B.stuckMaxAttempts);
    unit.y -= 10;
    expect(recoverBlockedMovement(unit, goal, index, terrain, 11)).toBe(false);
    expect(unit.stuck?.attempts).toBe(0);
  });
  it("does not treat enemy contact, arrival or an obstacle as a recovery opportunity", () => {
    const store = new SoldierStore(),
      unit = store.add("infantry", 0, 480, 600),
      index = new SpatialIndex(),
      terrain = new BattleTerrain("bridge");
    store.add("infantry", 1, 480, 591);
    index.rebuild(store.units);
    for (const time of [0, 1.5, 5])
      expect(
        recoverBlockedMovement(unit, { x: 480, y: 500 }, index, terrain, time),
      ).toBe(false);
    expect(
      recoverBlockedMovement(unit, { x: 480, y: 600 }, index, terrain, 10),
    ).toBe(false);
    expect(
      recoverBlockedMovement(unit, { x: 200, y: 550 }, index, terrain, 10),
    ).toBe(false);
    expect(unit.stuck).toBeUndefined();
  });
  it("collision-only displacements do not accumulate run-up or rotate a stationary soldier", () => {
    const store = new SoldierStore(),
      unit = store.add("cavalry", 0, 480, 700),
      terrain = new BattleTerrain("plains");
    for (let tick = 0; tick < 100; tick++) {
      unit.prevX = unit.x;
      unit.prevY = unit.y;
      unit.x += tick % 2 ? 1 : -1;
      unit.moving = true;
      unit.intendedTravel = { x: 0, y: 0 };
      settleMotion(store.units, terrain, 1 / B.hz);
      expect(unit.moving).toBe(false);
    }
    expect(unit.heading).toBe(0);
    expect(unit.chargeDistance).toBe(0);
  });
  it("only resolved forward self-motion, not a sideways collision push, contributes to run-up", () => {
    const store = new SoldierStore(),
      unit = store.add("cavalry", 0, 480, 700);
    unit.intendedTravel = { x: 0, y: -2 };
    unit.x += 5;
    unit.y -= 1;
    unit.moving = true;
    settleMotion(store.units, new BattleTerrain("plains"), 1 / B.hz);
    expect(unit.chargeDistance).toBe(1);
    expect(unit.heading).toBe(0);
  });
});

describe("Step 3 physical crowd invariants", () => {
  it("deploys 1000 mixed soldiers per side without clamping a cavalry wing onto identical positions", () => {
    const kinds = ["infantry", "spearman", "archer", "cavalry"] as const;
    const battle = new BattleEngine({
      ...setup(1000),
      roster: Array.from({ length: 1000 }, (_, id) => ({
        id,
        kind: kinds[id % 4],
        wounded: false,
      })),
      enemies: kinds.map((kind) => ({ kind, count: 250 })),
    });
    for (const team of [0, 1] as const) {
      const units = battle.store.units.filter(
        (u) => u.team === team && !u.hero,
      );
      expect(new Set(units.map((u) => `${u.x}:${u.y}`)).size).toBe(1000);
      expect(units.every((u) => battle.terrain.isFree(u, u.stats.radius))).toBe(
        true,
      );
    }
  });
  it.each([100, 500])(
    "%s soldiers on each side retain real bodies, obey walls and never cross through contacts",
    (count) => {
      const battle = new BattleEngine({
        ...setup(count, "bridge"),
        enemies: [{ kind: "infantry", count }],
      });
      let contacts = 0,
        minDistance = Infinity,
        crosses = 0,
        wallViolations = 0;
      for (let tick = 0; tick < 140 && !battle.result; tick++) {
        const before = new Map(
          battle.store.units.map((u) => [u.id, { x: u.x, y: u.y }]),
        );
        battle.step();
        for (const u of battle.store.units) {
          if (u.hp <= 0) continue;
          if (!battle.terrain.isFree(u, u.stats.radius)) wallViolations++;
          for (const team of [0, 1] as const)
            for (const v of battle.index.nearby(u.x, u.y, 14, team)) {
              if (v.id <= u.id || v.hp <= 0) continue;
              const d = Math.hypot(u.x - v.x, u.y - v.y);
              minDistance = Math.min(minDistance, d);
              if (u.team === v.team || d > u.stats.range + v.stats.radius + 1)
                continue;
              contacts++;
              const pu = before.get(u.id)!,
                pv = before.get(v.id)!;
              if (
                Math.abs(pu.x - pv.x) < 2 &&
                Math.abs(u.x - v.x) < 2 &&
                (pu.y - pv.y) * (u.y - v.y) < 0
              )
                crosses++;
            }
        }
      }
      expect({ contacts, minDistance, crosses, wallViolations }).toMatchObject({
        crosses: 0,
        wallViolations: 0,
      });
      expect(
        contacts,
        JSON.stringify({
          anchor: battle.formation.anchors,
          front: battle.store.units
            .filter((u) => u.hp > 0 && !u.hero)
            .map((u) => ({ team: u.team, x: u.x, y: u.y, target: u.target }))
            .filter((u) => u.y > 470 && u.y < 650)
            .slice(0, 20),
          squads: battle.squads.map((s) => ({ x: s.x, y: s.y })),
        }),
      ).toBeGreaterThan(0);
      expect(minDistance).toBeGreaterThan(1);
      expect(battle.store.units).toHaveLength(count * 2 + 1);
    },
    20000,
  );
});

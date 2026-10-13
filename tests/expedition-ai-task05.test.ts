import { describe, expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { moveArmy } from "../src/expedition/battle/movement";
import { expeditionBalance as B } from "../src/expedition/data/balance";
import { aiScenarios, aiSetup } from "../scripts/ai-scenarios";
import type { UnitKind } from "../src/expedition/model";
import { planFrontlineReserves } from "../src/expedition/battle/formation-slots";
import {
  locateSquads,
  planSquadRoutes,
  riderDestination,
  squadMarchOrigin,
} from "../src/expedition/battle/squad-tactics";
import { recoverBlockedMovement } from "../src/expedition/battle/movement-recovery";
import { steerAroundAllies } from "../src/expedition/battle/steering";
import { BattleTerrain } from "../src/expedition/battle/terrain";
import { SoldierStore } from "../src/expedition/battle/soldier-store";
import { SpatialIndex } from "../src/expedition/battle/spatial-index";
import { localMeleeTarget } from "../src/expedition/battle/local-targeting";
import {
  rangedRanges,
  rangedRetreat,
} from "../src/expedition/battle/ranged-distance";
import { chargeRules } from "../src/expedition/data/combat-rules";
import { aiRules } from "../src/expedition/data/ai-rules";
import { trialSetup } from "../src/expedition/trials/setup";
import { AIMetrics } from "../scripts/ai-metrics";
import { aiFailures } from "../scripts/ai-acceptance";

function duel(kind: UnitKind, count = 1) {
  const b = new BattleEngine({
    ...aiSetup(aiScenarios[0]),
    roster: Array.from({ length: count }, (_, id) => ({
      id,
      kind,
      wounded: false,
    })),
    enemies: [{ kind: "infantry", count: 2 }],
  });
  b.hero.x = 100;
  b.hero.y = 1000;
  b.hero.cooldown = Infinity;
  const u = b.store.units.find((v) => !v.hero && v.team === 0)!;
  const enemies = b.store.units.filter((v) => v.team === 1);
  b.squads[u.squad].x = 500;
  b.squads[u.squad].y = 650;
  u.x = 500;
  u.y = 650;
  u.slotX = 0;
  u.slotY = 0;
  enemies[0].x = 500;
  enemies[0].y = 500;
  enemies[1].x = 800;
  enemies[1].y = 300;
  for (const enemy of enemies) enemy.stats.speed = 0;
  b.index.rebuild(b.store.units);
  return { b, u, enemies };
}
function move(b: BattleEngine, time: number) {
  b.index.rebuild(b.store.units);
  moveArmy(b.store, b.squads, b.hero, b.index, b.terrain, time, 1 / B.hz);
}
describe("Task 05 distance control and action ownership", () => {
  it("an archer replaces an out-of-range lock with a legal firing target", () => {
    const { b, u, enemies } = duel("archer");
    enemies[0].y = u.y - u.stats.range - enemies[0].stats.radius - 1;
    enemies[1].x = u.x + 30;
    enemies[1].y = u.y - u.stats.range + 20;
    u.target = enemies[0].id;
    move(b, 0.05);
    expect(u.target).toBe(enemies[1].id);
    b.combat.tick(0.05);
    expect(u.attackTarget).toBe(enemies[1].id);
    expect(u.attackAt).toBeGreaterThan(0.05);
  });
  it("audits the natural 50v50 engagement without changing its deterministic outcome", () => {
    const observed = new BattleEngine(aiSetup(aiScenarios[0])),
      plain = new BattleEngine(aiSetup(aiScenarios[0]));
    const metrics = new AIMetrics(observed);
    while (!observed.result) {
      observed.step();
      metrics.tick(0);
      plain.step();
    }
    expect(observed.store.units.map((u) => [u.x, u.y, u.hp, u.target])).toEqual(
      plain.store.units.map((u) => [u.x, u.y, u.hp, u.target]),
    );
    const row = { id: 1, result: observed.result.reason, ...metrics.report() };
    expect(
      row.participationByKind.reduce((n, group) => n + group.total, 0),
    ).toBe(100);
    for (const group of row.participationByKind)
      expect(
        group.acted + group.deadWithoutActing + group.survivingWithoutActing,
      ).toBe(group.total);
    expect(aiFailures(row)).toEqual([]);
    expect(
      aiFailures({ ...row, invalidMeleeStarts: 1, result: "timeout" }),
    ).toContain("no out-of-range melee starts");
    expect(aiFailures({ ...row, populationRetained: false })).toContain(
      "finite coordinates and unchanged population",
    );
  });
  it("an approaching melee threat interrupts an archer draw even when its locked target is far away", () => {
    const { b, u, enemies } = duel("archer");
    u.target = enemies[0].id;
    u.thinkAt = 100;
    u.attackTarget = enemies[0].id;
    u.attackStarted = 0;
    u.attackAt = 0.42;
    u.cooldown = 1.3;
    enemies[1].x = 500;
    enemies[1].y = 625;
    move(b, 0.05);
    expect(u.y).toBeGreaterThan(650);
    expect(u.attackAt).toBe(-1);
    b.combat.tick(0.05);
    expect(b.combat.impacts).toHaveLength(0);
  });
  it("retreat uses separate entry and exit distances instead of switching at one boundary", () => {
    const { b, u, enemies } = duel("archer");
    enemies[0].y = 610;
    u.target = enemies[0].id;
    move(b, 0.05);
    const start = u.y;
    enemies[0].y = u.y - 55;
    move(b, 0.1);
    expect(u.y).toBeGreaterThan(start);
    enemies[0].y = u.y - 90;
    for (let tick = 3; tick < 20; tick++) move(b, tick / B.hz);
    b.combat.tick(1);
    expect(u.attackAt).toBeGreaterThan(1);
  });
  it("an archer recovering from retreat holds its safe band instead of marching straight back toward the threat", () => {
    const { b, u, enemies } = duel("archer");
    enemies[0].y = u.y - 55;
    b.squads[u.squad].y = u.y - 40;
    u.ranged = {
      mode: "firing",
      until: 1,
      checkAt: 0,
      threat: -1,
      x: u.x,
      y: u.y,
      progressAt: 0,
    };
    b.index.rebuild(b.store.units);
    expect(
      rangedRetreat(u, { x: u.x, y: u.y - 40 }, b.index, b.store, 0.05, 1),
    ).toBe(u);
    u.target = enemies[0].id;
    b.combat.tick(0.05);
    expect(u.attackAt).toBeGreaterThan(0.05);
  });
  it("a pike stops at the tip of its reach rather than taking another full step into the enemy", () => {
    const { b, u, enemies } = duel("spearman");
    enemies[0].y = 616;
    u.target = enemies[0].id;
    for (let tick = 1; tick <= 5; tick++) move(b, tick / B.hz);
    expect(u.y - enemies[0].y).toBeGreaterThanOrEqual(
      u.stats.range + enemies[0].stats.radius - 1,
    );
    expect(u.y - enemies[0].y).toBeLessThanOrEqual(
      u.stats.range + enemies[0].stats.radius,
    );
  });
  it("a dead windup target is released promptly without an impact against the replacement", () => {
    const { b, u, enemies } = duel("infantry");
    enemies[0].y = 635;
    enemies[1].x = 515;
    enemies[1].y = 640;
    u.target = enemies[0].id;
    u.attackTarget = enemies[0].id;
    u.attackAt = 0.24;
    u.cooldown = 0.82;
    u.thinkAt = 100;
    b.store.hurt(enemies[0], 1000, 0);
    move(b, 0.05);
    expect(u.target).toBe(enemies[1].id);
    expect(u.attackAt).toBe(-1);
    const hp = enemies[1].hp;
    b.combat.tick(0.3);
    expect(enemies[1].hp).toBe(hp);
  });
});

describe("Task 05 local claims, reinforcement and bounded cavalry routes", () => {
  it("frontal cavalry engages a reachable screen instead of rejecting an out-of-leash archer and waiting", () => {
    const { b, u, enemies } = duel("cavalry");
    enemies[0].y = u.y - 74;
    enemies[1].kind = "archer";
    enemies[1].x = u.x;
    enemies[1].y = u.y - 90;
    b.index.rebuild(b.store.units);
    moveArmy(
      b.store,
      b.squads,
      b.hero,
      b.index,
      new BattleTerrain("bridge"),
      0.05,
      1 / B.hz,
    );
    expect(u.target).toBe(enemies[0].id);
    expect(u.movementIntent).toBe("engaging");
  });
  it.each([0, 1] as const)(
    "cavalry without a flank follows the shared bridge queue on team %s",
    (team) => {
      const b = new BattleEngine({
        ...aiSetup(aiScenarios[0]),
        terrain: "bridge",
        roster: Array.from({ length: 80 }, (_, id) => ({
          id,
          kind: id < 16 ? "infantry" : "cavalry",
          wounded: false,
        })),
        enemies: [
          { kind: "infantry", count: 16 },
          { kind: "cavalry", count: 64 },
        ],
      });
      const riders = b.squads.filter(
        (s) => s.team === team && s.kind === "cavalry",
      );
      const before = riders.map((s) => ({ x: s.x, y: s.y }));
      const bodies = b.store.units.map((u) => [u.x, u.y]);
      const positions = locateSquads(b.squads, b.store);
      planSquadRoutes(positions, b.terrain, 0);
      b.formation.advance(positions, b.index, b.terrain, 1 / B.hz);
      expect(b.store.units.map((u) => [u.x, u.y])).toEqual(bodies);
      for (const [i, squad] of riders.entries()) {
        const travel = Math.hypot(squad.x - before[i].x, squad.y - before[i].y);
        expect(travel).toBeGreaterThan(0);
        expect(travel).toBeLessThanOrEqual(B.squadAdvance / B.hz + 1e-8);
        expect(squad.order?.phase).toBe("advance");
      }
      expect(new Set(riders.map((s) => `${s.home!.x},${s.home!.y}`)).size).toBe(
        riders.length,
      );
    },
  );
  it.each([
    [0, "blocked"],
    [1, "blocked"],
    [0, "depleted"],
    [1, "depleted"],
  ] as const)(
    "a stalled front cannot pin the reachable army on team %s (%s)",
    (team, cause) => {
      const b = new BattleEngine({
        ...aiSetup(aiScenarios[0]),
        terrain: "bridge",
        roster: Array.from({ length: 48 }, (_, id) => ({
          id,
          kind: id >= 16 ? "archer" : "infantry",
          wounded: false,
        })),
        enemies: [
          { kind: "infantry", count: 16 },
          { kind: "archer", count: 32 },
        ],
      });
      const direction = team === 0 ? 1 : -1;
      const frontUnits = b.store.units.filter(
        (u) => u.team === team && !u.hero && u.kind === "infantry",
      );
      for (const [i, front] of frontUnits.entries()) {
        front.y += 80 * direction;
        if (cause === "depleted" && i >= 9) b.store.hurt(front, 1000, 0);
        if (cause === "blocked")
          front.stuck = {
            x: front.x,
            y: front.y,
            since: 0,
            retryAt: 3,
            attempts: B.stuckMaxAttempts,
            goal: { x: front.x, y: front.y - 60 * direction },
          };
      }
      for (const u of b.store.units.filter((u) => u.team !== team))
        u.y = team === 0 ? 50 : 1070;
      b.index.rebuild(b.store.units);
      const before = b.formation.anchors[team].y;
      const bodies = b.store.units.map((u) => [u.x, u.y]);
      b.formation.advance(
        locateSquads(b.squads, b.store),
        b.index,
        b.terrain,
        1 / B.hz,
      );
      const advance = (before - b.formation.anchors[team].y) * direction;
      expect(advance).toBeGreaterThan(0);
      expect(advance).toBeLessThanOrEqual(B.squadAdvance / B.hz + 1e-8);
      expect(b.store.units.map((u) => [u.x, u.y])).toEqual(bodies);
    },
  );
  it("an exhausted queue recovery can take a clear physical step without ignoring body clearance", () => {
    const { b, u } = duel("infantry", 2);
    const terrain = new BattleTerrain("bridge");
    const ally = b.store.units.find(
      (v) => !v.hero && v.team === 0 && v.id !== u.id,
    )!;
    ally.x = u.x;
    const clearance =
      (u.stats.radius + ally.stats.radius) * B.softCollision +
      B.steeringClearance;
    ally.y = u.y - clearance - u.stats.speed / B.hz - 2;
    b.index.rebuild(b.store.units);
    const goal = { x: u.x, y: u.y - 60 };
    u.stuck = {
      x: u.x,
      y: u.y,
      since: 0,
      retryAt: 3,
      attempts: B.stuckMaxAttempts,
      goal,
    };
    expect(steerAroundAllies(u, goal, b.index, terrain, 3, true)).toEqual(goal);
    ally.y = u.y - clearance;
    u.avoidance = undefined;
    b.index.rebuild(b.store.units);
    expect(steerAroundAllies(u, goal, b.index, terrain, 4, true)).not.toEqual(
      goal,
    );
  });
  it("a blocked retreat can defend without stepping into the threat during its retry cooldown", () => {
    const { b, u, enemies } = duel("archer");
    enemies[0].y = 625;
    u.target = enemies[0].id;
    u.stats.speed = 0;
    for (let tick = 1; tick <= 36; tick++) move(b, tick / B.hz);
    expect(u.ranged?.mode).toBe("firing");
    u.stats.speed = 42;
    const before = { x: u.x, y: u.y };
    move(b, 1.85);
    b.combat.tick(1.85);
    expect({ x: u.x, y: u.y }).toEqual(before);
    expect(u.attackAt).toBeGreaterThan(1.85);
  });
  it("a crowded column still retries a local detour after the fast retry budget is exhausted", () => {
    const { b, u } = duel("infantry");
    const goal = { x: 500, y: 700 };
    for (const time of [0, 1.5, 2.25, 3])
      recoverBlockedMovement(u, goal, b.index, b.terrain, time);
    expect(u.stuck?.attempts).toBe(B.stuckMaxAttempts);
    expect(recoverBlockedMovement(u, goal, b.index, b.terrain, 5)).toBe(true);
    expect(u.stuck?.attempts).toBe(B.stuckMaxAttempts);
  });
  it("a rear queue cannot pull the leading column origin backwards", () => {
    const { b, u } = duel("infantry", 16),
      squad = b.squads[u.squad];
    squad.reformAt = 100;
    for (const id of squad.members) {
      const v = b.store.require(id);
      v.x = 480 + v.slotX;
      v.y = 650 + v.slotY + (v.slotY > 0 ? 80 : 0);
    }
    const p = locateSquads(b.squads, b.store).find(
      (p) => p.squad.id === squad.id,
    )!;
    expect(p.y).toBeGreaterThan(650);
    expect(squadMarchOrigin(p).y).toBe(650);
  });
  it("bridge approach lanes stay distinct and long detours around allies remain outside the wall", () => {
    const terrain = new BattleTerrain("bridge");
    const left = terrain.waypoint({ x: 300, y: 700 }, { x: 440, y: 500 });
    const right = terrain.waypoint({ x: 660, y: 700 }, { x: 520, y: 500 });
    expect(left.x).toBeLessThan(right.x);
    expect(terrain.isFree(left, 6)).toBe(true);
    expect(terrain.isFree(right, 6)).toBe(true);
    const store = new SoldierStore(),
      index = new SpatialIndex();
    const unit = store.add("infantry", 0, 480, 800);
    store.add("infantry", 0, 480, 790);
    store.add("infantry", 0, 490, 790);
    index.rebuild(store.units);
    steerAroundAllies(unit, { x: 480, y: 700 }, index, terrain, 1, true);
    expect(unit.avoidance?.next).toBeDefined();
    expect(terrain.isFree(unit.avoidance!.destination, unit.stats.radius)).toBe(
      true,
    );
    expect(terrain.isFree(unit.avoidance!.next!, unit.stats.radius)).toBe(true);
  });
  it("projecting a formation at a bridge wall preserves separate destinations for every column", () => {
    const terrain = new BattleTerrain("bridge");
    for (const center of [380, 580]) {
      const slots = [-22.5, -7.5, 7.5, 22.5].map((x) =>
        terrain.formationSlot({ x: center + x, y: 550 }, x, 28.7, 6.2),
      );
      expect(new Set(slots.map((p) => p.x)).size).toBe(4);
      expect(slots.every((p) => terrain.isFree(p, 6.2))).toBe(true);
      for (let i = 1; i < slots.length; i++)
        expect(slots[i].x - slots[i - 1].x).toBeGreaterThanOrEqual(15 - 1e-8);
    }
  });
  it("scores an unoccupied nearby enemy above an already crowded slightly closer enemy", () => {
    const { b, u, enemies } = duel("infantry", 8);
    enemies[0].x = 500;
    enemies[0].y = 590;
    enemies[1].x = 520;
    enemies[1].y = 590;
    for (const other of b.store.units.filter(
      (v) => v.team === 0 && v.id !== u.id,
    ))
      other.target = enemies[0].id;
    b.index.rebuild(b.store.units);
    b.index.prepareTargetClaims(b.store.units);
    expect(
      localMeleeTarget(u, { x: 500, y: 650 }, b.index, b.terrain)?.id,
    ).toBe(enemies[1].id);
    enemies[1].y = 450;
    b.index.rebuild(b.store.units);
    expect(
      localMeleeTarget(u, { x: 500, y: 650 }, b.index, b.terrain)?.id,
    ).toBe(enemies[0].id);
  });
  it.each([
    [0, "infantry"],
    [1, "infantry"],
    [0, "cavalry"],
    [1, "cavalry"],
  ] as const)(
    "reserves one rear squad for a damaged front on team %s (%s) without teleporting anyone",
    (team, kind) => {
      const b = new BattleEngine({
        ...aiSetup(aiScenarios[1]),
        roster: Array.from({ length: 48 }, (_, id) => ({
          id,
          kind,
          wounded: false,
        })),
        enemies: [{ kind, count: 48 }],
      });
      const rows = b.squads.filter((s) => s.team === team),
        direction = team === 0 ? 1 : -1;
      rows.forEach((s, i) => {
        s.home = { x: 0, y: i * 66 * direction };
        s.x = 480;
        s.y = (team === 0 ? 650 : 470) + i * 66 * direction;
        for (const id of s.members) {
          const u = b.store.require(id);
          u.x = s.x + u.slotX;
          u.y = s.y + u.slotY;
        }
      });
      for (const id of rows[0].members.slice(4))
        b.store.hurt(b.store.require(id), 1000, 0);
      const before = b.store.units.map((u) => [u.x, u.y, u.hp]);
      const positions = locateSquads(b.squads, b.store);
      planFrontlineReserves(positions, b.store, kind === "cavalry");
      expect(rows[1].pendingHome).toEqual({ x: 0, y: 15 * direction });
      expect(rows[2].pendingHome).toBeUndefined();
      planFrontlineReserves(positions, b.store, kind === "cavalry");
      expect(rows[2].pendingHome).toBeUndefined();
      expect(b.store.units.map((u) => [u.x, u.y, u.hp])).toEqual(before);
    },
  );
  it("switches sides after one blocked raid and uses a front approach after both attempts fail", () => {
    const b = new BattleEngine(trialSetup("B", "warrior", 1));
    const p = locateSquads(b.squads, b.store);
    planSquadRoutes(p, b.terrain, 0);
    const s = b.squads.find((s) => !s.team && s.kind === "cavalry")!;
    const rider = b.store.require(s.members[0]);
    rider.raid = { targetSquad: s.order!.targetSquad, phase: "bypass" };
    const side = s.order!.side;
    planSquadRoutes(p, b.terrain, chargeRules.raidReplanSeconds + 0.1);
    expect(s.order!.side).toBe(-side);
    rider.raid = { targetSquad: s.order!.targetSquad, phase: "bypass" };
    planSquadRoutes(p, b.terrain, 2 * (chargeRules.raidReplanSeconds + 0.1));
    expect(s.order!.phase).toBe("advance");
    expect(s.order!.fallbackUntil).toBeGreaterThan(12);
    expect(
      riderDestination(
        rider,
        s,
        p.find((p) => p.squad.id === s.order!.targetSquad),
        12.3,
      ),
    ).toBeUndefined();
  });
  it("the route deadline catches circling even if small movements keep resetting the progress timer", () => {
    const b = new BattleEngine(trialSetup("B", "warrior", 1));
    const p = locateSquads(b.squads, b.store);
    planSquadRoutes(p, b.terrain, 0);
    const s = b.squads.find((s) => !s.team && s.kind === "cavalry")!;
    const rider = b.store.require(s.members[0]);
    rider.raid = { targetSquad: s.order!.targetSquad, phase: "outward" };
    const due = s.order!.routeDeadline!;
    s.order!.routeProgress!.since = due - 0.1;
    planSquadRoutes(p, b.terrain, due + 0.05);
    expect(s.order!.routeAttempts).toBe(1);
  });
  it("ranged thresholds follow the real terrain-adjusted range", () => {
    const { u } = duel("archer");
    const forest = rangedRanges(u, 0.6),
      hill = rangedRanges(u, 1.28);
    expect(forest.maximumAttackRange).toBe(u.stats.range * 0.6);
    expect(hill.preferredRange).toBe(
      hill.maximumAttackRange * aiRules.archer.preferredRangeRatio,
    );
    expect(forest.resumeFireRange).toBeGreaterThan(forest.minimumSafeRange);
    expect(forest.preferredRange).toBeLessThan(forest.maximumAttackRange);
  });
  it("retreat does not restart attacks until it exits, and an already released arrow resolves once", () => {
    const { b, u, enemies } = duel("archer");
    u.target = enemies[0].id;
    b.combat.tick(0);
    b.combat.tick(0.45);
    expect(b.combat.impacts).toHaveLength(1);
    enemies[1].x = 500;
    enemies[1].y = 625;
    move(b, 0.5);
    expect(u.ranged?.mode).toBe("retreating");
    const hp = enemies[0].hp;
    b.combat.tick(1);
    const after = enemies[0].hp;
    expect(after).toBeLessThan(hp);
    b.combat.tick(1);
    expect(enemies[0].hp).toBe(after);
    expect(u.attackAt).toBe(-1);
  });
});

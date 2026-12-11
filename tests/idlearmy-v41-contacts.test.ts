import { describe, expect, it, vi } from "vitest";
import type { Point, Rect, Soldier, UnitKind } from "../src/battle-core/domain";
import { angleDelta } from "../src/battle-core/movement-policy";
import { createBattleKernel } from "../src/battle-core/kernel";
import type { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { secondMovementConfiguration as next, firstMovementConfiguration as prior } from "../src/idlearmy/battle/runtime";
import { makeBattle, tickTrace, dist, xy } from "./fixtures/idlearmy-movement";

const log = (id: string, data: unknown) => console.info(`V41B_${id} ${JSON.stringify(data)}`);
const mean = (v: readonly Soldier[]) => ({
  x: v.reduce((n, u) => n + u.x, 0) / v.length,
  y: v.reduce((n, u) => n + u.y, 0) / v.length,
});
const group = (b: ArmyBattle, id: number) => b.squads[id].members.map(i => b.store.require(i));
function obstacleConfig(base: typeof next, ...obstacles: Rect[]) {
  const { rules } = base;
  return { ...base, rules: { ...rules, terrains: { ...rules.terrains, plains: { ...rules.terrains.plains, obstacles } } } };
}

/** Send normal anchor commands through the real movement pipeline, without combat AI retargeting. */
function orders(b: ArmyBattle, destinations: Point[]) {
  vi.spyOn(b.regimentalFormation, "update").mockImplementation(() => {
    b.squads.forEach((squad, i) => {
      const dest = destinations[i];
      if (dest) Object.assign(b.regimentalFormation.commands.get(squad.regimentId!)!, {
        destination: dest, waiting: false,
      });
    });
  });
}

function maxOverlap(units: readonly Soldier[], teamOnly = true) {
  let max = 0;
  for (const a of units) for (const b of units)
    if (a.id < b.id && (teamOnly ? a.team === b.team : a.team !== b.team) && a.hp > 0 && b.hp > 0)
      max = Math.max(max, a.stats.radius + b.stats.radius - dist(a, b));
  return max;
}

describe("R024 turning; R026 formation routing; R032 local index", () => {
  it("bounds real infantry and cavalry reversal, then turns east and resumes travel", () => {
    function run(configuration: typeof next, kind: UnitKind) {
      const b = makeBattle([{ x: 400, y: 440, kind }], [], { configuration });
      const goals = [{ x: 400, y: 780 }];
      orders(b, goals);
      const unit = group(b, 0)[0];
      let maxTurn = 0, backward = 0, started = 0, heading = unit.heading;
      const trace = [];
      const origin = xy(unit);
      for (let i = 0; i < 60; i++) {
        if (i === 32) goals[0] = { x: 720, y: 500 };
        b.step();
        maxTurn = Math.max(maxTurn, Math.abs(angleDelta(unit.heading, heading)));
        heading = unit.heading;
        const { x, y } = unit.intendedTravel!;
        if (Math.hypot(x, y) > 0.05) {
          started ||= b.tick;
          if (x * Math.sin(heading) - y * Math.cos(heading) < -0.05) backward++;
        }
        trace.push([b.tick, unit.x, unit.y, unit.heading, x, y]);
      }
      return { maxTurn, backward, started, dx: unit.x - origin.x, dy: unit.y - origin.y, trace };
    }
    const old = run(prior, "infantry"), infantry = run(next, "infantry"), cavalry = run(next, "cavalry");
    log("R024", { old, infantry, cavalry });
    expect(old.backward).toBeGreaterThan(0);
    for (const record of [infantry, cavalry]) {
      expect(record.backward).toBe(0);
      expect(record.started).toBeGreaterThan(1);
      expect(record.dx).toBeGreaterThan(20);
      expect(record.dy).toBeGreaterThan(20);
    }
    expect(infantry.maxTurn).toBeCloseTo(next.rules.balance.facingTurnRate / 20);
    expect(cavalry.maxTurn).toBeLessThan(infantry.maxTurn);
    expect(cavalry.started).toBeGreaterThan(infantry.started);
  });

  it.each(["infantry", "cavalry"] as const)("keeps %s yaw monotonic until movement resumes on an unobstructed reversal", kind => {
    const b = makeBattle([{ x: 400, y: 440, kind }], [], { configuration: next });
    const [unit, ...others] = group(b, 0);
    for (const other of others) b.store.hurt(other, other.hp, 0);
    orders(b, [{ x: 400, y: 770 }]);
    const rows = tickTrace(b, 34, () => ({ heading: unit.heading, y: unit.y }));
    const turns = rows.slice(1).map((r, i) => angleDelta(r.sample.heading, rows[i].sample.heading)).filter(v => Math.abs(v) > 0.025);
    expect(new Set(turns.map(Math.sign)).size).toBe(1);
    expect(rows.at(-1)!.sample.y).toBeGreaterThan(rows[0].sample.y + 25);
  });

  it("shares real clearance-checked turns around opposite sides; disconnected goals do not leak through", () => {
    const wall = { x: 397, y: 493, width: 166, height: 61 };
    function run(configuration: typeof next) {
      const b = makeBattle([{ x: 445, y: 665 }, { x: 520, y: 665 }],
        [{ x: 445, y: 415 }, { x: 520, y: 415 }],
        { configuration: obstacleConfig(configuration, wall), stationaryRed: true });
      let unsafe = 0;
      const paths = new Map();
      let from = b.store.units.map(xy);
      const trace = tickTrace(b, 245, () => {
        for (const u of b.store.units) if (u.hp > 0 && !b.terrain.canMove(from[u.id], u, u.stats.radius)) unsafe++;
        from = b.store.units.map(xy);
        for (const p of b.terrain.navigation.debugRoutes()) {
          if (p.points.length <= 2) continue;
          expect(p.points.slice(1).every((point, i) => b.terrain.canMove(p.points[i], point, p.clearance!))).toBe(true);
          if (!paths.has(p.key)) paths.set(p.key, p);
        }
        return b.squads.slice(0, 2).map(xy);
      });
      return {
        joined: b.squads.slice(0, 2).map(s => s.members.filter(id => b.store.require(id).y < wall.y).length),
        minX: Math.min(...trace.map(t => t.sample[0].x)), maxX: Math.max(...trace.map(t => t.sample[1].x)),
        unsafe, searches: b.terrain.navigation.searches, paths: [...paths.values()],
        trace: trace.filter(t => t.tick % 5 === 0),
      };
    }
    const old = run(prior), now = run(next);
    const closed = makeBattle([{ x: 480, y: 670 }], [{ x: 480, y: 380 }], {
      configuration: obstacleConfig(next, { ...wall, x: 0, width: 960 }), stationaryRed: true,
    });
    tickTrace(closed, 110, () => xy(closed.squads[0]));
    log("R026", { old, now, closed: { searches: closed.terrain.navigation.searches, routes: closed.terrain.navigation.debugRoutes() } });
    expect(now.paths.filter(p => ["formation:0", "formation:1"].includes(p.key))).toHaveLength(2);
    expect(now.minX).toBeLessThan(wall.x);
    expect(now.maxX).toBeGreaterThan(wall.x + wall.width);
    expect(now.joined.every(count => count >= 6)).toBe(true);
    expect(now.unsafe).toBe(0);
    expect(now.searches).toBeLessThan(20);
    expect(closed.squads[0].y).toBeGreaterThan(wall.y + wall.height);
    expect(closed.terrain.navigation.debugRoutes().find(p => p.key === "formation:0")?.points).toEqual([]);
    expect(closed.terrain.navigation.searches).toBeLessThan(8);
  });

  it.each([prior, next].map(configuration => ({ configuration, version: configuration.rulesVersion })))(
    "$version matches linear broadphase and exact neighbours before and after rebuild, and uses local candidates in combat",
    ({ configuration }) => {
    const b = makeBattle([{ x: 300, y: 650 }, { x: 660, y: 650 }], [{ x: 300, y: 520 }, { x: 660, y: 520 }], { configuration });
    const a = b.store.units[0], opposite = b.store.units.find(u => u.team === 1)!;
    function check(indexAt: Point, radius: number) {
      for (const team of [0, 1] as const) {
        const expected = b.store.units.filter(u => u.hp > 0 && u.team === team &&
          u.x - u.stats.radius <= indexAt.x + radius && u.x + u.stats.radius >= indexAt.x - radius &&
          u.y - u.stats.radius <= indexAt.y + radius && u.y + u.stats.radius >= indexAt.y - radius);
        const actual = b.index.nearby(indexAt.x, indexAt.y, radius, team);
        const ids = (items: readonly Soldier[]) => items.map(u => u.id).sort((x, y) => x - y);
        expect(ids(actual)).toEqual(ids(expected));
        expect(ids(actual.filter(u => dist(u, indexAt) <= radius))).toEqual(ids(
          b.store.units.filter(u => u.hp > 0 && u.team === team && dist(u, indexAt) <= radius),
        ));
      }
    }
    check(a, 18);
    check({ x: opposite.x - opposite.stats.radius, y: opposite.y }, 0);
    const former = xy(opposite);
    opposite.x += 61;
    b.store.hurt(b.store.units[1], b.store.units[1].hp, 0);
    b.index.rebuild(b.store.units);
    check(former, 12);
    check(opposite, 15);
    expect(b.index.nearby(former.x, former.y, 1, 1)).not.toContain(opposite);
    const original = b.index.nearby.bind(b.index);
    let calls = 0, candidates = 0, largest = 0;
    vi.spyOn(b.index, "nearby").mockImplementation((...args) => {
      const local = original(...args);
      calls++;
      candidates += local.length;
      largest = Math.max(largest, local.length);
      return local;
    });
    for (let i = 0; i < 115; i++) b.step();
    log("R032", { version: configuration.rulesVersion, roles: b.store.units.length, calls, candidates, largest, damage: b.statistics.damage });
    expect(calls).toBeGreaterThan(0);
    expect(candidates / calls).toBeLessThan(b.store.units.length / 2);
    expect(largest).toBeLessThan(b.store.units.length / 2);
    expect(b.statistics.damage).toBeGreaterThan(0);
    },
  );
});

describe("R027-R030 actual contact and terrain", () => {
  it("records movement, stalls and overlap as friendly formations pass in opposite directions", () => {
    function run(configuration: typeof next, wall?: Rect) {
      const b = makeBattle([{ x: 345, y: 530, count: 20 }, { x: 615, y: 546, count: 20 }], [],
        { configuration: wall ? obstacleConfig(configuration, wall) : configuration });
      const g = [group(b, 0), group(b, 1)];
      orders(b, [{ x: 640, y: 530 }, { x: 320, y: 546 }]);
      let depth = 0, streak = 0, longest = 0, turns = 0;
      const prev = new Map<number, { y: number; sign: number }>();
      const rows = tickTrace(b, 305, () => {
        const centers = g.map(mean);
        const overlap = maxOverlap(b.store.units);
        depth = Math.max(depth, overlap);
        streak = overlap > 4 ? streak + 1 : 0;
        longest = Math.max(longest, streak);
        for (const u of b.store.units) {
          const old = prev.get(u.id);
          const sign = old && Math.abs(u.y - old.y) > 0.3 ? Math.sign(u.y - old.y) : old?.sign ?? 0;
          if (old?.sign && sign !== old.sign && u.x > 445 && u.x < 515) turns++;
          prev.set(u.id, { y: u.y, sign });
        }
        return { centers, overlap };
      });
      const stalls = rows.slice(1).filter((row, i) => row.tick > 15 &&
        row.sample.centers.some((p, side) => Math.abs(p.x - (side ? 320 : 640)) > 35 &&
          Math.abs(p.x - rows[i].sample.centers[side].x) < 0.25)).length;
      return {
        depth, longest, turns, stalls, end: rows.at(-1)!.sample,
        arrived: g.map((units, side) => units.filter(u => side ? u.x < 380 : u.x > 580).length),
        trace: rows.filter(t => t.tick % 5 === 0),
      };
    }
    const old = run(prior), now = run(next);
    const besideWall = run(next, { x: 425, y: 405, width: 120, height: 95 });
    log("R027_028", { old, now, besideWall });
    expect(now.arrived.every(count => count >= 16)).toBe(true);
    expect(now.longest).toBeLessThan(14);
    expect(now.end.overlap).toBeLessThan(3);
    expect(now.stalls).toBeLessThan(80);
    expect(besideWall.arrived.every(count => count >= 16)).toBe(true);
  });

  it.each([prior, next].map(configuration => ({ configuration, version: configuration.rulesVersion })))(
    "$version keeps a live full screen in front but advances through a real opening and raids enemy archers",
    ({ configuration }) => {
    const base = { ...configuration, rules: { ...configuration.rules, balance: { ...configuration.rules.balance, meleeKnockback: 0 } } };
    for (const count of [10, 20]) {
      const b = makeBattle([{ x: 480, y: 655, count }], [
        { x: 480, y: 495 }, { x: 425, y: 495 }, { x: 535, y: 495 }, { x: 480, y: 380, kind: "archer" },
      ],
        { configuration: base, stationaryRed: true, profile: stats => ({ ...stats, damage: 0 }) });
      const blue = group(b, 0), red = group(b, 1);
      let overrun = 0, depth = 0;
      const lines = tickTrace(b, 125, () => {
        const at = mean(red);
        overrun += blue.filter(u => Math.abs(u.x - at.x) < 11 && u.y < at.y - 10).length;
        depth = Math.max(depth, maxOverlap(b.store.units, false));
        return mean(blue);
      });
      expect(overrun).toBe(0);
      expect(lines.at(-1)!.sample.y).toBeLessThan(570);
      expect(red.every(u => u.hp > 0)).toBe(true);
      // Break the middle formation and send the normal anchor toward the
      // reserve. The two wings remain real hostile bodies, not a scripted line.
      for (const u of red) b.store.hurt(u, u.hp, b.time);
      orders(b, [{ x: 480, y: 392 }]);
      const after = tickTrace(b, 125, () => mean(blue));
      const left = group(b, 2).filter(u => u.hp > 0);
      const right = group(b, 3).filter(u => u.hp > 0);
      const edges = [Math.max(...left.map(u => u.x + u.stats.radius)), Math.min(...right.map(u => u.x - u.stats.radius))];
      const passed = blue.filter(u => u.x - u.stats.radius > edges[0] && u.x + u.stats.radius < edges[1] &&
        u.y + u.stats.radius < 495).length;
      const aliveWings = left.length + right.length;
      log("R029_screen", { version: configuration.rulesVersion, count, overrun, depth, aliveWings, edges, passed,
        before: lines.filter(t => t.tick % 20 === 0), after: after.filter(t => t.tick % 20 === 0) });
      expect(aliveWings).toBe(22);
      expect(passed).toBeGreaterThan(0);
    }
    const raid = makeBattle([{ x: 620, y: 680, kind: "cavalry" }, { x: 480, y: 630 }],
      [{ x: 480, y: 455 }, { x: 490, y: 340, kind: "archer" }], { configuration });
    tickTrace(raid, 245, () => mean(group(raid, 0)));
    log("R029_raid", { version: configuration.rulesVersion, ...raid.statistics.cavalry[0] });
    expect(raid.statistics.cavalry[0].ridersHittingArchers).toBeGreaterThan(0);
    },
  );

  it("separates a compressed friendly group at the boundary while a real attack knocks its edge soldier", () => {
    function run(configuration: typeof next) {
      const b = makeBattle([{ x: 430, y: 650, count: 20 }], [{ x: 440, y: 390 }], { configuration });
      const allies = group(b, 0), attacker = group(b, 1)[0], target = allies[0];
      const r = target.stats.radius;
      const edgeY = r + 12;
      Object.assign(attacker, {
        x: 438, y: edgeY + 13, attackAt: 0.05, attackTarget: target.id, cooldown: Infinity,
      });
      for (let i = 0; i < 6; i++) {
        Object.assign(allies[i], {
          x: 438 + (i - 1) * 2.2, y: edgeY + Number(i > 2) * 3,
          control: i === 0 ? undefined : { untilTick: 7, immuneUntilTick: 7 },
          cooldown: Infinity,
        });
      }
      const hitAmounts: number[] = [];
      const pushes: number[] = [];
      b.events.subscribe(e => {
        if (e.type === "damage" && e.targetId === target.id) hitAmounts.push(e.amount);
        if (e.type === "knockback" && e.targetId === target.id) pushes.push(e.amount);
      });
      const rows = tickTrace(b, 32, () => ({ peak: maxOverlap(allies), target: xy(target) }));
      return { hitAmounts, pushes, rows, alive: b.store.alive[0] };
    }
    const old = run(prior), now = run(next);
    log("R028_boundary", { old, now });
    expect(now.hitAmounts.some(n => n > 0)).toBe(true);
    expect(now.pushes).toHaveLength(1);
    expect(now.rows[0].sample.peak).toBeGreaterThan(5);
    expect(now.rows.at(-1)!.sample.peak).toBeLessThan(3);
    expect(now.alive).toBe(21);
  });

  it("rejects a free-endpoint wall sweep in movement and knockback without blocking a real bridge", () => {
    const wall = { x: 475, y: 480, width: 2, height: 100 };
    function run(configuration: typeof next) {
      const configured = obstacleConfig(configuration, wall);
      const b = makeBattle([{ x: 400, y: 510 }], [{ x: 590, y: 510 }], { configuration: configured });
      const u = b.store.units[0], v = b.store.units.at(-1)!;
      Object.assign(u, { x: 490, y: 520, prevX: 460, prevY: 520 });
      b.terrain.constrain(u);
      const moveX = u.x;
      Object.assign(u, { x: 460, y: 520 });
      Object.assign(v, { x: 450, y: 520 });
      const kernel = createBattleKernel({
        ...configured.rules, charge: { ...configured.rules.charge, displacementStep: 40 },
      });
      const knockback = kernel.motion.displaceFrom(v, u, 40, b.terrain);
      return { moveX, knockback, x: u.x };
    }
    const old = run(prior), now = run(next);
    expect(old.moveX).toBe(490);
    expect(old.knockback).toBe(40);
    expect(now.moveX).toBeLessThan(wall.x);
    expect(now.x).toBeLessThan(wall.x);
    const b = makeBattle([{ x: 480, y: 745 }], [{ x: 480, y: 405 }], { configuration: next, terrain: "bridge", stationaryRed: true });
    let from = b.store.units.map(xy), crossings = 0;
    tickTrace(b, 215, () => {
      for (const u of b.store.units) if (u.hp > 0 && !b.terrain.canMove(from[u.id], u, u.stats.radius)) crossings++;
      from = b.store.units.map(xy);
      return mean(group(b, 0));
    });
    log("R030", { old, now, crossings, damage: b.statistics.damage, bridgeY: mean(group(b, 0)).y });
    expect(crossings).toBe(0);
    expect(b.statistics.damage).toBeGreaterThan(0);
    expect(mean(group(b, 0)).y).toBeLessThan(485);
    expect(b.terrain.canAttack({ x: 394, y: 570 }, { x: 405, y: 570 }, false)).toBe(false);
  });

  it("assaults a real rear ramp without cutting through the cliff and lands melee damage after ascending", () => {
    const world = { ...next.rules.maps.legacy, width: 1700 };
    const b = makeBattle([{ x: 604, y: 620 }], [{ x: 765, y: 405, kind: "archer" }], {
      configuration: next, scene: { terrain: "highland", highlandId: "single-rear", world },
      stationaryRed: true, profile: (stats, side) => side === 1 ? { ...stats, range: 0, damage: 0 } : stats,
    });
    const climbing = new Set<number>();
    const ramp = new Set<number>();
    let misses = 0, from = b.store.units.map(xy), damageAbove = 0;
    b.events.subscribe(e => {
      if (e.type === "damage" && e.observation?.source.team === 0 && b.terrain.elevation(e.observation.source) >= 0.95)
        damageAbove += e.amount;
    });
    const rows = tickTrace(b, 365, () => {
      for (const u of b.store.units) if (u.hp > 0) {
        if (!b.terrain.canMove(from[u.id], u, u.stats.radius)) misses++;
        if (u.team === 0 && b.terrain.elevation(u) > 0) {
          ramp.add(u.id);
          if (b.terrain.elevation(u) >= 0.95) climbing.add(u.id);
        }
      }
      from = b.store.units.map(xy);
      return mean(group(b, 0));
    });
    log("R030_slope", { climbing: climbing.size, ramp: ramp.size, damageAbove, misses,
      searches: b.terrain.navigation.searches, trace: rows.filter(r => r.tick % 10 === 0) });
    expect(misses).toBe(0);
    expect(climbing.size).toBeGreaterThan(0);
    expect(damageAbove).toBeGreaterThan(0);
  });
});

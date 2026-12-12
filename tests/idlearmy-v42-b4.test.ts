import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { angleDelta } from "../src/battle-core/movement-policy";
import { b4Scenario } from "../src/idlearmy/data/b4-scenarios";
import { b5Scenario } from "../src/idlearmy/data/b5-scenarios";
import { timedAttackPose } from "../src/expedition/rendering/unit-cache";
import { continuousFrontageConfiguration, sharedFrontageConfiguration } from "../src/idlearmy/battle/runtime";
import { makeBattle, tickTrace } from "./fixtures/idlearmy-movement";

const quantile = (values: readonly number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? Number(sorted[Math.floor((sorted.length - 1) * q)].toFixed(2)) : 0;
};

function trace(input: BattleScenario, ticks = 380) {
  const session = new ScenarioBattle(input), b = session.battle;
  const units = b.store.units;
  const distances: number[] = [], startGaps: number[] = [], overlapDepth: number[] = [];
  const starts = new Map<number, number>(), impacts = new Map<number, number>(), startTick = new Map<string, number>();
  const attacks: { tick: number; unit: number; foe: number; squad: number; targetSquad: number; side: string }[] = [];
  const impactsSeen = new Set<string>();
  const overlapTimes = new Map<string, number>();
  const lastImpact = new Map<number, { foe: number; tick: number }>();
  const engagement = [new Set<number>(), new Set<number>()];
  const pressure = [0, 0], threeSides = [0, 0], longest = [0, 0], streak = [0, 0];
  const idle = new Map<number, { length: number; max: number; reason: string }>();
  const depleted = new Map<number, number>();
  const plans: unknown[] = [];
  const motion = units.map(() => ({ dx: 0, dy: 0, turn: 0 }));
  const hitDelay: number[] = [], impactGaps: number[] = [];
  let walls = 0, windupMotion = 0, turns = 0, reversals = 0, cancellations = 0, repeat = 0, severe = 0, overlapTicks = 0;
  const contactSide = (u: { x: number; y: number; team: number }, v: { x: number; y: number }) => {
    const dx = u.x - v.x, dy = u.y - v.y;
    return Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx < 0 ? "left" : "right") :
      dy * (u.team === 0 ? 1 : -1) < 0 ? "rear" : "front";
  };
  b.events.subscribe(e => {
    const u = e.sourceId === null ? undefined : b.store.get(e.sourceId), v = e.targetId === null ? undefined : b.store.get(e.targetId);
    if (!u || !v) return;
    if (e.type === "attackCancelled") cancellations++;
    if (e.type === "attackStarted") {
      const last = starts.get(u.id);
      if (last !== undefined) startGaps.push(b.tick - last);
      starts.set(u.id, b.tick);
      startTick.set(`${u.id}:${e.attackId}`, b.tick);
    }
    if (e.type !== "attackHit" || e.amount <= 0) return;
    const key = `${u.id}:${e.attackId}:${v.id}`, began = startTick.get(`${u.id}:${e.attackId}`);
    if (began !== undefined) hitDelay.push(b.tick - began);
    if (impactsSeen.has(key)) repeat++;
    impactsSeen.add(key);
    const previousImpact = impacts.get(u.id);
    if (previousImpact !== undefined) impactGaps.push(b.tick - previousImpact);
    impacts.set(u.id, b.tick);
    distances.push(Math.hypot(u.x - v.x, u.y - v.y));
    lastImpact.set(u.id, { foe: v.id, tick: b.tick });
    engagement[u.team].add(u.id);
    const side = contactSide(u, v);
    attacks.push({ tick: b.tick, unit: u.id, foe: v.id, squad: u.squad, targetSquad: v.squad, side });
  });
  const squadIds = b.squads.map(s => s.id);
  const initial = units.map(u => ({ x: u.x, y: u.y }));
  while (b.tick < ticks && b.acceptsCommands) {
    const previous = units.map(u => ({ x: u.x, y: u.y, heading: u.heading, windup: u.attackAt >= 0 }));
    session.advance();
    const touching = new Set<string>();
    const active = [new Set<string>(), new Set<string>()];
    const orders = new Map((b.describeContactLine() ?? []).map(order => [order.id, order]));
    for (const [i, u] of units.entries()) {
      if (u.hp <= 0) continue;
      const p = previous[i], turn = angleDelta(u.heading, p.heading), dx = u.x - p.x, dy = u.y - p.y;
      if (!b.terrain.canMove(p, u, u.stats.radius)) walls++;
      if (p.windup && u.attackAt >= 0 && u.moving) windupMotion++;
      if (turn * motion[i].turn < -.01) turns++;
      if (dx * motion[i].dx + dy * motion[i].dy < -.16) reversals++;
      Object.assign(motion[i], { turn, dx, dy });
      const action = lastImpact.get(u.id);
      const target = action && b.store.get(action.foe);
      if (action && target && target.hp > 0 && b.tick - action.tick <= Math.ceil((u.stats.interval + .1) * b.hz) &&
          Math.hypot(u.x - target.x, u.y - target.y) <= b.terrain.attackRange(u) + target.stats.radius + .5 &&
          b.terrain.canAttack(u, target, false)) active[u.team].add(contactSide(u, target));
      const wait = idle.get(u.id) ?? { length: 0, max: 0, reason: "" };
      wait.length = u.moving || u.attackAt >= 0 || u.cooldown > b.time ? 0 : wait.length + 1;
      if (wait.length > wait.max) {
        wait.max = wait.length;
        wait.reason = u.movementWait ?? orders.get(u.id)?.reason ?? "no active order";
      }
      idle.set(u.id, wait);
      for (const side of [0, 1] as const) for (const v of b.index.nearby(u.x, u.y, u.stats.radius, side)) {
        if (v.hp <= 0 || v.id <= u.id) continue;
        const depth = 1 - Math.hypot(u.x - v.x, u.y - v.y) / (u.stats.radius + v.stats.radius);
        if (depth < .01) continue;
        overlapDepth.push(depth);
        if (depth > .6) severe++;
        const pair = `${u.id}:${v.id}`;
        touching.add(pair);
        const run = (overlapTimes.get(pair) ?? 0) + 1;
        overlapTimes.set(pair, run);
        overlapTicks = Math.max(overlapTicks, run);
      }
    }
    for (const team of [0, 1] as const) {
      const both = active[team].has("left") && active[team].has("right");
      if (both) pressure[team]++;
      if (both && active[team].has("front")) threeSides[team]++;
      streak[team] = both ? streak[team] + 1 : 0;
      longest[team] = Math.max(longest[team], streak[team]);
    }
    for (const pair of overlapTimes.keys()) if (!touching.has(pair)) overlapTimes.delete(pair);
    for (const id of squadIds) if (!depleted.has(id) && !units.some(u => u.squad === id && u.hp > 0)) depleted.set(id, b.tick);
    if (b.tick % 40 === 0) plans.push({ tick: b.tick, squads: b.squads.map(s => {
      const live = units.filter(u => u.squad === s.id && u.hp > 0);
      const command = b.regimentalFormation.commands.get(s.regimentId!);
      return { id: s.id, center: command?.center, target: command?.targetSquad, flank: command?.flankManeuver?.side,
        remaining: live.length, powerFraction: +live.reduce((sum, u) => sum + u.hp / u.stats.hp, 0).toFixed(2),
        radius90: quantile(live.map(u => Math.hypot(u.x - (command?.center.x ?? s.x), u.y - (command?.center.y ?? s.y))), .9),
        idle: live.filter(u => !u.moving && u.attackAt < 0 && u.cooldown <= b.time).length };
    }) });
  }
  const result = { tick: b.tick, walls, windupMotion, turns, reversals, cancellations, repeat, severe, overlapTicks,
    distance: [.1, .5, .9].map(q => quantile(distances, q)),
    overlap: [.5, .95, 1].map(q => quantile(overlapDepth, q)),
    starts: [0, .5].map(q => quantile(startGaps, q)), impacts: [0, .5].map(q => quantile(impactGaps, q)),
    delay: [0, .5].map(q => quantile(hitDelay, q)), hits: attacks.length, plans, attacks, depleted: Object.fromEntries(depleted),
    pressure, threeSides, longest, participants: engagement.map(g => g.size),
    idle: [...idle].filter(([, row]) => row.max >= 30).map(([id, row]) => ({ id, max: row.max, reason: row.reason })),
    dead: [0, 1].map(team => units.filter(u => u.team === team && u.hp <= 0).length),
    initial, units: units.map(u => ({ id: u.id, squad: u.squad, hp: u.hp, x: u.x, y: u.y, target: u.target })) };
  session.dispose();
  return result;
}

const overview = ({ attacks, initial: _initial, units: _units, ...stats }: ReturnType<typeof trace>) => ({
  ...stats, frontBySquad: Object.fromEntries([...new Set(attacks.map(a => a.squad))].map(id => {
    const hits = attacks.filter(a => a.squad === id);
    return [id, { first: hits[0].tick, people: new Set(hits.map(h => h.unit)).size, hits: hits.length }];
  })),
});

it("B.4-5 measures integrated E pressure, faster hit cadence and arrival before the front collapses", () => {
  const results = (["b3", "shared", "play"] as const).map(preset => trace(b4Scenario("E", preset), 440));
  console.info("B4_E_INTEGRATION", JSON.stringify(results.map(overview)));
  const [old, equal, fast] = results;
  for (const result of [equal, fast]) {
    expect(result.initial).toEqual(old.initial);
    expect(result.walls + result.repeat + result.severe).toBe(0);
    expect(result.distance[1]).toBeLessThan(old.distance[1]);
    expect(result.threeSides[1]).toBeGreaterThan(45);
    expect(result.longest[1]).toBeGreaterThan(20);
    for (const lane of [2, 3]) {
      const wing = result.attacks.filter(a => a.squad === lane);
      expect(wing[0].tick).toBeLessThan(result.depleted[1] ?? result.tick);
      expect(new Set(wing.map(a => a.unit)).size).toBeGreaterThan(18);
    }
  }
  expect(fast.starts[1]).toBeLessThan(equal.starts[1]);
  expect(fast.delay[0]).toBe(4);
}, 20_000);

it("B.4-1 compares actual A and E contact at identical attack speed and legal geometry", () => {
  for (const key of ["A", "E"] as const) {
    const a = b4Scenario(key, "b3"), b = b4Scenario(key, "density");
    expect(a.armies).toEqual(b.armies);
    expect(a.seed).toBe(b.seed);
    const old = trace(a), next = trace(b);
    console.info("B4_DENSITY", key, JSON.stringify([overview(old), overview(next)]));
    expect(old.initial).toEqual(next.initial);
    expect(next.distance[1]).toBeLessThan(old.distance[1]);
    expect(next.walls).toBe(0);
    expect(next.windupMotion).toBe(0);
    expect(next.repeat).toBe(0);
    expect(next.overlap[0]).toBeLessThan(.40);
    expect(next.reversals).toBeLessThan(old.reversals + 60);
    expect(next.starts[0]).toBe(old.starts[0]);
    if (key === "E") for (const lane of [2, 3]) {
      const first = next.attacks.find(a => a.squad === lane);
      expect(first?.tick ?? Infinity).toBeLessThan(next.depleted[1] ?? next.tick);
    }
  }
}, 20_000);

function relief(traceResult: ReturnType<typeof trace>) {
  const cleared = traceResult.depleted[3] ?? traceResult.tick + 1;
  const helped = traceResult.attacks.filter(a => a.squad === 0 && a.targetSquad === 4 && a.tick < cleared);
  const first = helped[0]?.tick ?? null;
  return { first, cleared, soldiers: [...new Set(helped.map(a => a.unit))], hits: helped.length,
    remainingFrontHits: first === null ? 0 :
      traceResult.attacks.filter(a => a.squad === 0 && a.targetSquad === 3 && a.tick >= first).length };
}

it.each(["reinforce", "elite"] as const)("B.4-4 measures pre-clear adjacent support and continued home combat: %s", key => {
  const before = b4Scenario(key, "command"), after = b4Scenario(key, "shared");
  expect(before.armies).toEqual(after.armies);
  expect(before.seed).toBe(after.seed);
  const old = trace(before), next = trace(after);
  const oldRelief = relief(old), nextRelief = relief(next);
  console.info("B4_SHARED", key, JSON.stringify({ old: { ...overview(old), relief: oldRelief },
    next: { ...overview(next), relief: nextRelief } }));
  expect(next.walls).toBe(0);
  expect(next.repeat).toBe(0);
  expect(next.starts).toEqual(old.starts);
  expect(nextRelief.soldiers.length).toBeGreaterThan(2);
  expect(nextRelief.soldiers.length).toBeGreaterThan(oldRelief.soldiers.length);
  expect(nextRelief.first ?? Infinity).toBeLessThan(oldRelief.first ?? Infinity);
  expect(nextRelief.remainingFrontHits).toBeGreaterThan(1);
}, 20_000);

it.each([sharedFrontageConfiguration, continuousFrontageConfiguration])(
  "$rulesVersion cannot pass straight through an intact advancing enemy screen", configuration => {
  const b = makeBattle([{ x: 480, y: 677, count: 20 }], [
    { x: 432, y: 424 }, { x: 480, y: 424 }, { x: 528, y: 424 },
  ], { configuration, profile: stats => ({ ...stats, damage: 0 }) });
  const blue = b.store.units.filter(u => u.team === 0), red = b.store.units.filter(u => u.team === 1);
  const bypass = new Set<number>(), leaked = new Set<number>();
  let starts = 0, advance = 0;
  b.events.subscribe(e => { if (e.type === "attackStarted") starts++; });
  tickTrace(b, 170, () => {
    const min = Math.min(...red.map(u => u.x - u.stats.radius)), max = Math.max(...red.map(u => u.x + u.stats.radius));
    advance = Math.max(advance, Math.max(...red.map(u => u.y)) - 424);
    for (const u of blue) {
      if (u.x + u.stats.radius < min || u.x - u.stats.radius > max) bypass.add(u.id);
      const row = red.filter(v => Math.abs(u.x - v.x) <= u.stats.radius + v.stats.radius);
      if (row.length && u.y + u.stats.radius < Math.min(...row.map(v => v.y - v.stats.radius)) && !bypass.has(u.id))
        leaked.add(u.id);
    }
  });
  console.info("INTACT_SCREEN", configuration.rulesVersion, JSON.stringify({ starts, advance, bypass: [...bypass], leaked: [...leaked] }));
  expect(red.every(u => u.hp > 0)).toBe(true);
  expect(starts).toBeGreaterThan(0);
  expect(advance).toBeGreaterThan(60);
  expect(leaked.size).toBe(0);
});

it("B.4-4 does not share a front through a solid dividing wall, and keeps the original narrow fight legal", () => {
  const scene = b4Scenario("reinforce", "shared");
  const separated = trace({ ...scene, commands: [{ type: "testBlockers", tick: 0,
    obstacles: [{ x: 410, y: 60, width: 25, height: 860 }], expectedAccepted: true }] }, 260);
  const narrowed = trace(b4Scenario("narrow", "shared"), 340);
  console.info("B4_BOUNDARIES", JSON.stringify([overview(separated), overview(narrowed)]));
  expect(separated.walls).toBe(0);
  expect(separated.attacks.some(a => a.squad === 0 && a.targetSquad === 3)).toBe(true);
  expect(separated.attacks.some(a => a.squad === 0 && a.targetSquad !== 3)).toBe(false);
  expect(narrowed.walls).toBe(0);
  expect(narrowed.participants.every(n => n > 10)).toBe(true);
}, 20_000);

it("B.5 keeps real windup, narrow terrain and attacks after officer loss", () => {
  const narrow = trace(b5Scenario("narrow", "play"), 340);
  const officer = trace(b5Scenario("officer", "play"));
  expect(narrow.participants.every(n => n > 10)).toBe(true);
  expect(narrow.walls + narrow.repeat + officer.walls + officer.repeat).toBe(0);
  expect(narrow.windupMotion + officer.windupMotion).toBe(0);
  expect(officer.delay).toEqual([4, 4]);
  expect(officer.starts).toEqual([12, 12]);
  expect(officer.attacks.filter(a => a.tick > 65 && a.squad === 0).length).toBeGreaterThan(5);
  console.info("B5_GUARDS", JSON.stringify({ narrow: narrow.participants,
    windupMotion: officer.windupMotion, delay: officer.delay, starts: officer.starts,
    postOfficerHits: officer.attacks.filter(a => a.tick > 65 && a.squad === 0).length }));
}, 20_000);

it("B.4-2 lands a real 4-tick windup and a 12-tick weapon cadence without late wings", () => {
  const normal = b4Scenario("E", "density"), fast = b4Scenario("E", "cadence");
  expect(fast.armies).toEqual(normal.armies);
  const a = new ScenarioBattle(normal), b = new ScenarioBattle(fast);
  b.battle.store.units.forEach((u, i) => {
    const ordinary = a.battle.store.units[i].stats;
    expect(u.stats).toEqual({ ...ordinary, interval: ordinary.interval / 1.4, windup: ordinary.windup * .75 });
  });
  a.dispose(); b.dispose();
  const old = trace(normal), next = trace(fast);
  console.info("B4_CADENCE", JSON.stringify([overview(old), overview(next)]));
  expect(old.starts).toEqual([17, 17]);
  expect(next.starts).toEqual([12, 12]);
  expect(next.impacts).toEqual([12, 12]);
  expect(next.delay).toEqual([4, 4]);
  expect(next.repeat).toBe(0);
  expect(next.windupMotion).toBe(0);
  expect(next.walls).toBe(0);
  for (const lane of [2, 3]) expect(next.attacks.find(a => a.squad === lane)?.tick ?? Infinity)
    .toBeLessThan(next.depleted[1] ?? next.tick);
  expect(timedAttackPose(.15, .18, .82 / 1.4, .05)).toBeLessThan(.5);
  expect(timedAttackPose(.20, .18, .82 / 1.4, .05)).toBe(.5);
  expect(timedAttackPose(.38, .18, .82 / 1.4, .05)).toBeUndefined();
}, 20_000);

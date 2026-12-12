import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { angleDelta } from "../src/battle-core/movement-policy";
import { b4Scenario } from "../src/idlearmy/data/b4-scenarios";
import { timedAttackPose } from "../src/expedition/rendering/unit-cache";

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
  const depleted = new Map<number, number>();
  const plans: unknown[] = [];
  const motion = units.map(() => ({ dx: 0, dy: 0, turn: 0 }));
  const hitDelay: number[] = [], impactGaps: number[] = [];
  let walls = 0, windupMotion = 0, turns = 0, reversals = 0, cancellations = 0, repeat = 0, severe = 0, overlapTicks = 0;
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
    const lastImpact = impacts.get(u.id);
    if (lastImpact !== undefined) impactGaps.push(b.tick - lastImpact);
    impacts.set(u.id, b.tick);
    distances.push(Math.hypot(u.x - v.x, u.y - v.y));
    const dx = u.x - v.x, dy = u.y - v.y;
    const side = Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx < 0 ? "left" : "right") :
      dy * (u.team === 0 ? 1 : -1) < 0 ? "rear" : "front";
    attacks.push({ tick: b.tick, unit: u.id, foe: v.id, squad: u.squad, targetSquad: v.squad, side });
  });
  const squadIds = b.squads.map(s => s.id);
  const initial = units.map(u => ({ x: u.x, y: u.y }));
  while (b.tick < ticks && b.acceptsCommands) {
    const previous = units.map(u => ({ x: u.x, y: u.y, heading: u.heading, windup: u.attackAt >= 0 }));
    session.advance();
    const touching = new Set<string>();
    for (const [i, u] of units.entries()) {
      if (u.hp <= 0) continue;
      const p = previous[i], turn = angleDelta(u.heading, p.heading), dx = u.x - p.x, dy = u.y - p.y;
      if (!b.terrain.canMove(p, u, u.stats.radius)) walls++;
      if (p.windup && u.attackAt >= 0 && u.moving) windupMotion++;
      if (turn * motion[i].turn < -.01) turns++;
      if (dx * motion[i].dx + dy * motion[i].dy < -.16) reversals++;
      Object.assign(motion[i], { turn, dx, dy });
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
    for (const pair of overlapTimes.keys()) if (!touching.has(pair)) overlapTimes.delete(pair);
    for (const id of squadIds) if (!depleted.has(id) && !units.some(u => u.squad === id && u.hp > 0)) depleted.set(id, b.tick);
    if (b.tick % 40 === 0) plans.push({ tick: b.tick, squads: b.squads.map(s => {
      const live = units.filter(u => u.squad === s.id && u.hp > 0);
      const command = b.regimentalFormation.commands.get(s.regimentId!);
      return { id: s.id, center: command?.center, target: command?.targetSquad, flank: command?.flankManeuver?.side,
        remaining: live.length, idle: live.filter(u => !u.moving && u.attackAt < 0 && u.cooldown <= b.time).length };
    }) });
  }
  const result = { tick: b.tick, walls, windupMotion, turns, reversals, cancellations, repeat, severe, overlapTicks,
    distance: [.1, .5, .9].map(q => quantile(distances, q)),
    overlap: [.5, .95, 1].map(q => quantile(overlapDepth, q)),
    starts: [0, .5].map(q => quantile(startGaps, q)), impacts: [0, .5].map(q => quantile(impactGaps, q)),
    delay: [0, .5].map(q => quantile(hitDelay, q)), hits: attacks.length, plans, attacks, depleted: Object.fromEntries(depleted),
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

import { expect, it } from "vitest";
import { bodyPathClear } from "../src/battle-core/contact-space";
import { frontageDistance as distance } from "../src/battle-core/frontage-windows";
import { angleDelta } from "../src/battle-core/movement-policy";
import type { Point, Soldier } from "../src/battle-core/domain";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { experimentCases, experimentScenario, type ExperimentCase } from "../src/idlearmy/data/engagement-experiment-scenarios";

type Variant = Parameters<typeof experimentScenario>[2];
const n2 = (n: number) => +n.toFixed(2);
const average = (units: readonly Point[]) => units.reduce((sum, p) => ({
  x: sum.x + p.x / units.length, y: sum.y + p.y / units.length,
}), { x: 0, y: 0 });

function readCase(key: ExperimentCase, baseline: boolean, variant?: Variant) {
  const input = experimentScenario(key, baseline, variant);
  const session = new ScenarioBattle(input), b = session.battle;
  const units = b.store.units;
  const roster = b.armies[0].formations, owners = units.map(u => [u.formationId, u.armyId, u.leader]);
  const prev = units.map(u => ({ x: u.x, y: u.y, heading: u.heading, actionable: 0, reachable: 0, started: 0 }));
  const data = roster.map(f => ({
    initial: f.units.length, first: 0, hits: 0, sideAt: 0, diagonalTicks: 0, maxSpread: 0,
    active: 0, alive: 0, legal: 0, unused: new Set<number>(), missedNear: new Set<number>(),
    route: 0, advance: 0, samples: 0, phase: {} as Record<string, number>,
    delay: { turn: 0, body: 0, terrain: 0, gather: 0, noWindow: 0, accessibleButIdle: 0 },
    started: new Set<number>(), sides: new Set<number>(), path: [] as number[][],
    ranks: Array.from({ length: 5 }, () => ({ active: 0, waiting: 0 })),
  }));
  const lastCenter = roster.map(f => average(f.units));
  let line = 0, first = 0, walls = 0, crosses = 0, casualties = 0, maxEnemySpread = 0;
  let overlapPeak = 0, overlapPairTicks = 0, longestOverlap = 0, reversals = 0, turns = 0, knockback = 0;
  const overlaps = new Map<string, number>(), gaps: { squad: number; point: Point; tick: number; filled?: number; id?: number }[] = [];
  const lastMotion = new Map<number, { x: number; y: number; angle: number }>();
  const begin = performance.now();
  b.events.subscribe(e => {
    const u = e.sourceId === null ? undefined : b.store.get(e.sourceId);
    if (e.type === "death" && e.targetId !== null) {
      const lost = b.store.get(e.targetId);
      if (lost?.team === 0) {
        casualties++;
        if (lost.y <= Math.min(lost.y, ...units.filter(v => v.hp > 0 && v.squad === lost.squad).map(v => v.y)) + 9)
          gaps.push({ squad: lost.squad, point: { x: lost.x, y: lost.y }, tick: e.tick });
      }
    }
    if (u?.team !== 0) return;
    if (e.type === "knockback") knockback += e.amount;
    const reg = data[roster.findIndex(f => f.progress.id === u.formationId)];
    if (e.type === "attackStarted") { reg.started.add(u.id); prev[u.id].started = e.tick; }
    if (e.type !== "attackHit" || e.amount <= 0) return;
    reg.first ||= e.tick;
    first ||= e.tick;
    reg.hits++;
    if (Math.abs(u.x - 480) > 35) crosses++;
  });
  const isLegal = (u: Soldier, e: Soldier) => e.hp > 0 && distance(u, e) <= b.terrain.attackRange(u) + e.stats.radius &&
    b.terrain.canAttack(u, e, false);
  const reachable = (u: Soldier, foes: readonly Soldier[]) => foes.some(e => {
    if (!(e.hp > 0) || distance(u, e) > b.terrain.attackRange(u) + e.stats.radius + 25) return false;
    const minimum = e.stats.radius + u.stats.radius + .6;
    const d = Math.min(b.terrain.attackRange(u) + e.stats.radius - .8, minimum + 4.5);
    if (d < minimum) return false;
    const angle = Math.atan2(u.y - e.y, u.x - e.x);
    return [-.85, -.42, 0, .42, .85].some(offset => {
      const p = { x: e.x + Math.cos(angle + offset) * d, y: e.y + Math.sin(angle + offset) * d };
      return distance(u, p) <= 25 && b.terrain.canAttack(p, e, false) &&
        b.terrain.canMove(u, p, u.stats.radius) && bodyPathClear(u, p, b.index, true);
    });
  });
  session.applyCurrentCommands();
  while (b.tick < 360 && b.acceptsCommands) {
    b.step();
    const orders = new Map((b.describeContactLine() ?? []).map(o => [o.id, o]));
    let engaged = 0;
    const enemies = units.filter(u => u.team === 1 && u.hp > 0);
    if (enemies.length) maxEnemySpread = Math.max(maxEnemySpread, Math.max(...enemies.map(u => u.x)) - Math.min(...enemies.map(u => u.x)));
    for (const u of units) {
      if (u.hp > 0 && !b.terrain.canMove(prev[u.id], u, u.stats.radius)) walls++;
      if (u.team === 1) Object.assign(prev[u.id], { x: u.x, y: u.y, heading: u.heading });
    }
    const overlapsNow = new Set<string>();
    for (const u of units) if (u.team === 0 && u.hp > 0) {
      for (const v of b.index.nearby(u.x, u.y, u.stats.radius, 0)) {
        if (v.hp <= 0 || v.id <= u.id) continue;
        const ratio = 1 - distance(u, v) / (u.stats.radius + v.stats.radius);
        if (ratio <= .01) continue;
        const k = `${u.id}:${v.id}`;
        overlapPeak = Math.max(overlapPeak, ratio);
        overlapPairTicks++;
        overlapsNow.add(k);
        const count = (overlaps.get(k) ?? 0) + 1;
        overlaps.set(k, count); longestOverlap = Math.max(longestOverlap, count);
      }
      for (const g of gaps) if (!g.filled && g.squad === u.squad && b.tick > g.tick && b.tick < g.tick + 80 &&
        distance(prev[u.id], g.point) >= u.stats.radius * 1.65 && distance(u, g.point) < u.stats.radius * 1.65) {
        g.filled = b.tick;
        g.id = u.id;
      }
    }
    for (const k of overlaps.keys()) if (!overlapsNow.has(k)) overlaps.delete(k);
    for (let i = 0; i < roster.length; i++) {
      const reg = data[i], living = roster[i].units.filter(u => u.hp > 0);
      if (!living.length) continue;
      const current = average(living), from = lastCenter[i], dx = current.x - from.x, dy = current.y - from.y;
      const spread = Math.max(...living.map(u => distance(u, current)));
      const stage = orders.get(living[0].id)?.stage ?? (orders.size ? "legacy-contact-orders" : "march");
      reg.phase[stage] = (reg.phase[stage] ?? 0) + 1;
      const wing = living.map(u => orders.get(u.id)?.wing).filter(w => w);
      wing.forEach(w => reg.sides.add(w!));
      if (wing.length >= living.length * .8) reg.sideAt ||= b.tick;
      if (b.tick % 10 === 0) reg.path.push([b.tick, n2(current.x), n2(current.y), n2(spread), living.length]);
      if (!reg.first && (!first || b.tick <= first + 55)) {
        reg.route += distance(current, from);
        reg.advance += -dy;
        reg.samples++;
        reg.maxSpread = Math.max(reg.maxSpread, spread);
        if (Math.abs(dx) > .35 && dy < -.35) reg.diagonalTicks++;
      }
      lastCenter[i] = current;
      const edge = Math.min(...living.map(u => u.y));
      for (const u of living) {
        const p = prev[u.id], order = orders.get(u.id);
        const foes = b.index.nearby(u.x, u.y, 57, 1);
        const target = b.store.get(u.attackTarget);
        const inReach = foes.some(e => isLegal(u, e));
        const active = target && u.attackAt >= 0 && isLegal(u, target);
        const rank = Math.min(4, Math.max(0, Math.floor((u.y - edge) / (u.stats.radius * 2 + .6))));
        if (first && b.tick >= first && b.tick < first + 160) {
          reg.alive++;
          if (active) { engaged++; reg.active++; reg.ranks[rank].active++; }
          else reg.ranks[rank].waiting++;
          if (inReach) reg.legal++;
          const idle = !u.moving && !active && b.time >= u.cooldown && b.tick - p.started > 20;
          p.actionable = idle && inReach ? p.actionable + 1 : 0;
          if (p.actionable >= 20) reg.unused.add(u.id);
          if (b.tick % 5 === 0) p.reachable = idle && !inReach && reachable(u, foes) ? p.reachable + 1 : 0;
          if (p.reachable >= 4) { reg.missedNear.add(u.id); reg.delay.accessibleButIdle++; }
        }
        if (!first || b.tick < first + 110) {
          if (u.movementWait) reg.delay[u.movementWait]++;
          else if (!u.moving && !active) {
            if (order?.reason === "no-lane" || order?.reason === "no-window" || order?.reason === "blocked") reg.delay.noWindow++;
            else if (Math.abs(angleDelta(u.heading, p.heading)) > .04) reg.delay.turn++;
            else reg.delay.gather++;
          }
        }
        const actual = { x: u.x - p.x, y: u.y - p.y, angle: angleDelta(u.heading, p.heading) };
        const prevMove = lastMotion.get(u.id);
        if (first && prevMove) {
          if (actual.x * prevMove.x + actual.y * prevMove.y < -.12) reversals++;
          if (actual.angle * prevMove.angle < -.005) turns++;
        }
        lastMotion.set(u.id, actual);
        Object.assign(p, { x: u.x, y: u.y, heading: u.heading });
      }
    }
    if (engaged >= 3) line ||= b.tick;
  }
  expect(walls).toBe(0);
  expect(units.map(u => [u.formationId, u.armyId, u.leader])).toEqual(owners);
  return { key, baseline, variant, first, line, crosses, casualties, maxEnemySpread: n2(maxEnemySpread), tick: b.tick,
    turns, reversals, overlapPeak: n2(overlapPeak), overlapPairTicks, longestOverlap, knockback: n2(knockback),
    gaps: gaps.filter(g => g.filled),
    ticksObservedWallMs: n2(performance.now() - begin), regiments: data.map(r => ({
      ...r, activeRatio: r.alive ? n2(100 * r.active / r.alive) : 0, advanceRate: n2(r.advance / (r.samples / 20 || 1)),
      pathRate: n2(r.route / (r.samples / 20 || 1)), configuredMarchSpeed: roster[data.indexOf(r)].officer.stats.speed,
      started: r.started.size, unused: r.unused.size, missedNear: r.missedNear.size, sides: [...r.sides],
    })) };
}

it.each(experimentCases)("compares the same input and actual attack availability: %s", key => {
  const v3 = readCase(key, true), experiment = readCase(key, false);
  console.info("MW_AUDIT", JSON.stringify({ v3, experiment }));
  expect(experiment.knockback).toBe(0);
  expect(experiment.overlapPeak).toBeLessThan(.3);
  expect(experiment.first).toBeLessThanOrEqual(v3.first);
  expect(experiment.regiments.every(r => r.hits > 0)).toBe(true);
  expect(experiment.regiments.every(r => r.unused === 0)).toBe(true);
  expect(experiment.regiments[0].activeRatio).toBeGreaterThan(v3.regiments[0].activeRatio);
  if (key === "C") {
    expect(experiment.regiments[1].hits).toBeGreaterThan(v3.regiments[1].hits);
    expect(experiment.regiments[1].started).toBeGreaterThan(v3.regiments[1].started);
  } else {
    expect(experiment.regiments[0].missedNear).toBe(0);
  }
  if (key === "D") {
    expect(experiment.casualties).toBeGreaterThan(0);
    expect(experiment.gaps.length).toBeGreaterThan(v3.gaps.length);
  }
});

it("retains hard walls and weapon legality on a narrow approach", () => {
  const v3 = readCase("C", true, "narrow"), experiment = readCase("C", false, "narrow");
  console.info("MW_AUDIT", JSON.stringify({ v3, experiment }));
  expect(experiment.first).toBeGreaterThan(0);
});

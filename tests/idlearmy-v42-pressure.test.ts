import { expect, it } from "vitest";
import { bodyPathClear } from "../src/battle-core/contact-space";
import type { Point, Soldier } from "../src/battle-core/domain";
import { frontageDistance as distance } from "../src/battle-core/frontage-windows";
import { angleDelta } from "../src/battle-core/movement-policy";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { engagementExperimentConfiguration, phaseA1MovementScale, pressureComparisonConfiguration,
  pressurePlaytestConfiguration } from "../src/idlearmy/battle/runtime";
import { experimentScenario, pressureScenario, type ExperimentCase } from "../src/idlearmy/data/engagement-experiment-scenarios";

const pct = (n: number, total: number) => +(n * 100 / (total || 1)).toFixed(1);
const round = (value: number) => +value.toFixed(2);
const offsets = [[0, -1], [-.707, -.707], [.707, -.707]] as const;

function observe(key: ExperimentCase, variant: "A" | "equal" | "play", narrow?: "narrow") {
  const input = variant === "A" ? experimentScenario(key, false, narrow) : pressureScenario(key, variant === "equal", narrow);
  const session = new ScenarioBattle(input), b = session.battle;
  const { units } = b.store;
  const friends = units.filter(u => u.team === 0), foes = units.filter(u => u.team === 1);
  const living = (side: Soldier[]) => side.filter(u => u.hp > 0);
  const initial = new Map(friends.map(u => {
    const squad = friends.filter(v => v.squad === u.squad);
    return [u.id, { y: u.y, rear: u.y >= Math.min(...squad.map(v => v.y)) + u.stats.radius * 2,
      left: Math.min(...squad.map(v => v.x)), right: Math.max(...squad.map(v => v.x)) }];
  }));
  const last = units.map(u => ({ x: u.x, y: u.y, heading: u.heading, moving: false, turn: 0, idle: 0 }));
  const shoulder = new Set<number>(), flankers = new Set<number>(), stranded = new Set<number>(), engaged = new Set<number>();
  const losses: { tick: number; spot: Point; startFront: number; gained: number; passed: number }[] = [];
  const pressureUnits = new Set<number>();
  let first = 0, flankFirst = 0, flankHits = 0, hits = 0, pressureSteps = 0;
  let walking = 0, waiting = 0, available = 0, interrupted = 0, turns = 0, walls = 0;
  const stalls = { body: 0, terrain: 0, turn: 0, noMove: 0 };

  const offFront = (u: Soldier, e: Soldier) =>
    Math.abs(u.x - e.x) > Math.abs(u.y - e.y) * 1.1 && u.y >= e.y - u.stats.radius * 2;
  b.events.subscribe(event => {
    if (event.type === "death" && event.team === 1 && event.targetId !== null) {
      const e = b.store.get(event.targetId);
      const front = e && living(friends).filter(u => Math.abs(u.x - e.x) <= u.stats.radius * 2.5 &&
        Math.abs(u.y - e.y) < 45).map(u => u.y);
      if (e && front?.length)
        losses.push({ tick: event.tick, spot: { x: e.x, y: e.y }, startFront: Math.min(...front), gained: 0, passed: 0 });
    }
    if (event.type !== "attackHit" || event.amount <= 0 || event.sourceId === null || event.targetId === null) return;
    const u = b.store.get(event.sourceId), e = b.store.get(event.targetId);
    if (!u || !e || u.team !== 0) return;
    first ||= event.tick;
    hits++;
    engaged.add(u.id);
    if (offFront(u, e)) {
      flankFirst ||= event.tick;
      flankHits++;
      flankers.add(u.id);
    }
  });
  session.applyCurrentCommands();
  while (b.tick < 300 && b.acceptsCommands) {
    b.step();
    const orders = new Map((b.describeContactLine() ?? []).map(o => [o.id, o]));
    const liveFoes = living(foes), liveFriends = living(friends);
    for (const u of units) {
      const p = last[u.id];
      if (u.hp > 0 && !b.terrain.canMove(p, u, u.stats.radius)) walls++;
      if (u.team === 0 && u.hp > 0) {
        const opening = initial.get(u.id)!;
        const nearby = liveFoes.filter(e => distance(u, e) < 65);
        const forwardTravel = p.y - u.y;
        if (opening.rear && nearby.length && (u.x < opening.left - 4 || u.x > opening.right + 4) &&
            opening.y - u.y > u.stats.radius * 2 && u.moving && forwardTravel > .3) shoulder.add(u.id);
        if (u.moving && orders.get(u.id)?.pressure) { pressureSteps++; pressureUnits.add(u.id); }
        if (!engaged.has(u.id) && nearby.length && u.attackAt < 0) {
          available++;
          if (u.moving) walking++;
          else {
            waiting++;
            stalls[u.movementWait ?? "noMove"]++;
            if (p.moving) interrupted++;
          }
          const front = Math.max(...nearby.map(e => e.y));
          const canAdvance = !u.moving && !nearby.some(e =>
            distance(u, e) <= b.terrain.attackRange(u) + e.stats.radius && b.terrain.canAttack(u, e, false)) &&
            offsets.some(([x, y]) => {
              const next = { x: u.x + x * u.stats.radius, y: u.y + y * u.stats.radius };
              return next.y >= front - u.stats.radius * 1.8 && b.terrain.canMove(u, next, u.stats.radius) &&
                bodyPathClear(u, next, b.index, true, u, true, b.configuration.rules.balance.softCollision);
            });
          p.idle = canAdvance ? p.idle + 1 : 0;
          if (p.idle >= 20) stranded.add(u.id);
        } else p.idle = 0;
        const turn = angleDelta(u.heading, p.heading);
        if (nearby.length && turn * p.turn < -.005) turns++;
        p.turn = turn;
      }
      Object.assign(p, { x: u.x, y: u.y, heading: u.heading, moving: u.moving });
    }
    for (const loss of losses) if (b.tick > loss.tick && b.tick <= loss.tick + 24) {
      for (const u of liveFriends) if (Math.abs(u.x - loss.spot.x) <= u.stats.radius * 2.5 && u.moving) {
        loss.gained = Math.max(loss.gained, loss.startFront - u.y);
        loss.passed = Math.max(loss.passed, loss.spot.y - u.y);
      }
    }
  }
  session.dispose();
  return { first, hits, flankFirst, flankHits, flankers: flankers.size, rearToShoulder: shoulder.size,
    pressureSteps, pressureUnits: pressureUnits.size, walking, waiting, preHitWalkingPct: pct(walking, available),
    preHitMeanWalkSeconds: round(walking / b.hz / friends.length), preHitMeanWaitSeconds: round(waiting / b.hz / friends.length),
    stranded: stranded.size, interrupted, turns, stalls, walls, enemyDeaths: losses.length,
    afterDeathAdvance: round(losses.reduce((sum, k) => sum + k.gained, 0) / (losses.length || 1)),
    deepFollowups: losses.filter(k => k.passed >= 4).length };
}

it("uses unchanged attack parameters and isolates the 110% movement multiplier", () => {
  const a = engagementExperimentConfiguration.rules;
  const equal = pressureComparisonConfiguration.rules, fast = pressurePlaytestConfiguration.rules;
  expect(equal.unitProfiles).toEqual(a.unitProfiles);
  expect(equal.balance).toEqual(a.balance);
  expect(fast.balance).toEqual({ ...a.balance, squadAdvance: a.balance.squadAdvance * phaseA1MovementScale });
  for (const kind of ["infantry", "archer", "spearman", "cavalry"] as const) {
    expect(fast.unitProfiles[kind]).toEqual({ ...a.unitProfiles[kind], speed: a.unitProfiles[kind].speed * 1.1 });
  }
  const slowBattle = new ScenarioBattle(pressureScenario("A", true));
  const fastBattle = new ScenarioBattle(pressureScenario("A"));
  const aUnit = slowBattle.battle.store.units[0], bUnit = fastBattle.battle.store.units[0];
  expect(bUnit.stats.speed / aUnit.stats.speed).toBeCloseTo(1.1);
  const start = { x: aUnit.x, y: aUnit.y };
  for (let i = 0; i < 12; i++) { slowBattle.battle.step(); fastBattle.battle.step(); }
  expect(distance(bUnit, start) / distance(aUnit, start)).toBeCloseTo(1.1, 1);
  expect(bUnit.walkDistance! / aUnit.walkDistance!).toBeCloseTo(1.1, 1);
  slowBattle.dispose();
  fastBattle.dispose();
});

it.each(["A", "B", "D", "C"] as const)("%s observes equal-speed AI before separately testing 110% playback", key => {
  const old = observe(key, "A"), equal = observe(key, "equal"), play = observe(key, "play");
  console.info("PHASEA1_TRACE", JSON.stringify({ key, old, equal, play }));
  for (const result of [equal, play]) {
    expect(result.walls).toBe(0);
    expect(result.hits).toBeGreaterThan(0);
    expect(result.pressureUnits).toBeGreaterThan(0);
  }
  if (key !== "C") {
    expect(equal.preHitMeanWaitSeconds).toBeLessThan(old.preHitMeanWaitSeconds);
    expect(equal.interrupted).toBeLessThan(old.interrupted);
  }
  if (key === "A") expect(equal.flankHits).toBeGreaterThan(old.flankHits);
  if (key === "D") expect(play.deepFollowups).toBeGreaterThan(0);
});

it("keeps local movement inside traversable terrain at 110%", () => {
  const play = observe("C", "play", "narrow");
  expect(play.walls).toBe(0);
  expect(play.first).toBeGreaterThan(0);
});

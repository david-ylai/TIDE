import { expect, it } from "vitest";
import { bodyPathClear } from "../src/battle-core/contact-space";
import { frontageDistance as distance } from "../src/battle-core/frontage-windows";
import { angleDelta } from "../src/battle-core/movement-policy";
import type { Soldier } from "../src/battle-core/domain";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { twoRankScenario } from "../src/idlearmy/data/two-rank-scenarios";
import { contactWrapScenario } from "../src/idlearmy/data/contact-wrap-scenarios";
import { contactWrapConfiguration, twoRankPlaytestConfiguration } from "../src/idlearmy/battle/runtime";
import { contactEnvelope } from "../src/battle-core/contact-envelope";

const round = (n: number) => +n.toFixed(2);
type AttackSide = "left" | "right" | "front" | "rear";
function attackSide(u: Soldier, foe: Soldier): AttackSide {
  const dx = u.x - foe.x, dy = u.y - foe.y;
  if (Math.abs(dx) >= Math.abs(dy) * 1.10) return dx < 0 ? "left" : "right";
  return dy * (u.team === 0 ? 1 : -1) >= 0 ? "front" : "rear";
}

function trace(input: BattleScenario) {
  const session = new ScenarioBattle(input), b = session.battle;
  const units = b.store.units;
  const side = (team: number) => units.filter(u => u.team === team && u.hp > 0);
  const starts = [0, 1].map(team => side(team).map(u => u.x));
  const span = (xs: number[]) => xs.length ? Math.max(...xs) - Math.min(...xs) : 0;
  const first = [0, 0], firstPlan = [0, 0], beforeWidth = starts.map(span);
  const both = [0, 0], longest = [0, 0], continuous = [0, 0], turns = [0, 0], reversals = [0, 0];
  const forwardWing = [new Set<number>(), new Set<number>()], wingHit = [new Set<number>(), new Set<number>()];
  const launch = [0, 1].map(() => ({ left: new Set<number>(), right: new Set<number>(), front: new Set<number>(), rear: new Set<number>() }));
  const hit = [0, 1].map(() => ({ left: new Set<number>(), right: new Set<number>(), front: new Set<number>(), rear: new Set<number>() }));
  const hitBy = new Set<number>();
  const contact = new Set<number>();
  const depthSamples = [0, 0], packedSamples = [0, 0];
  let walls = 0, beforeContactOrders = 0;
  const previous = units.map(u => ({ x: u.x, y: u.y, heading: u.heading, delta: 0, dx: 0, dy: 0, opportunity: 0, wait: 0,
    maxOpportunity: 0, maxWait: 0, rearWait: 0, maxRearWait: 0, reason: new Map<string, number>() }));
  b.events.subscribe(event => {
    if (event.sourceId === null || event.targetId === null) return;
    const u = b.store.get(event.sourceId), foe = b.store.get(event.targetId);
    if (!u || !foe) return;
    const direction = attackSide(u, foe);
    if (event.type === "attackStarted") launch[u.team][direction].add(u.id);
    if (event.type !== "attackHit" || event.amount <= 0) return;
    hit[u.team][direction].add(u.id);
    hitBy.add(u.id);
    if (forwardWing[u.team].has(u.id) && (direction === "left" || direction === "right")) wingHit[u.team].add(u.id);
  });
  const legal = (u: Soldier, foe: Soldier) => foe.hp > 0 && distance(u, foe) <= b.terrain.attackRange(u) + foe.stats.radius &&
    b.terrain.canAttack(u, foe, false);
  session.applyCurrentCommands();
  while (b.tick < 440 && b.acceptsCommands) {
    const teams = [side(0), side(1)];
    for (const u of units) if (u.hp > 0 && !contact.has(u.squad) && teams[1 - u.team].some(e => legal(u, e))) {
      contact.add(u.squad);
      first[u.team] ||= b.tick + 1;
    }
    for (const team of [0, 1] as const) if (!first[team])
      beforeWidth[team] = Math.max(beforeWidth[team], span(teams[team].map(u => u.x)));
    b.step();
    const orders = new Map((b.describeContactLine() ?? []).map(order => [order.id, order]));
    const active = [new Map<number, Set<AttackSide>>(), new Map<number, Set<AttackSide>>()];
    for (const u of units) {
      const p = previous[u.id], dx = u.x - p.x, dy = u.y - p.y, delta = angleDelta(u.heading, p.heading);
      if (u.hp <= 0) continue;
      if (!b.terrain.canMove(p, u, u.stats.radius)) walls++;
      const order = orders.get(u.id), direction = u.team === 0 ? -1 : 1;
      if (order) {
        firstPlan[u.team] ||= b.tick;
        if (!contact.has(u.squad)) beforeContactOrders++;
      }
      if (order?.wing && u.moving && direction * dy > .25) forwardWing[u.team].add(u.id);
      const nearby = teams[1 - u.team].filter(e => e.hp > 0 && distance(u, e) <= 60);
      if (nearby.length) {
        if (dx * p.dx + dy * p.dy < -.12) reversals[u.team]++;
        if (delta * p.delta < -.005) turns[u.team]++;
        const foe = u.attackAt >= 0 ? b.store.get(u.attackTarget) : undefined;
        const isActive = foe && legal(u, foe);
        if (isActive) {
          const directions = active[u.team].get(foe.squad) ?? new Set<AttackSide>();
          directions.add(attackSide(u, foe));
          active[u.team].set(foe.squad, directions);
        }
        const canAttack = nearby.some(e => legal(u, e));
        const nearbyAllies = teams[u.team].filter(v => v.hp > 0 && v.squad === u.squad &&
          Math.abs(v.x - u.x) <= u.stats.radius * 1.6);
        const depth = Math.max(0, ...nearbyAllies.map(v => direction * (v.y - u.y)));
        const resting = !isActive && !u.moving && !canAttack;
        depthSamples[u.team]++;
        const packed = resting && depth > u.stats.radius * 3.8;
        if (packed) packedSamples[u.team]++;
        p.rearWait = packed ? p.rearWait + 1 : 0;
        p.maxRearWait = Math.max(p.maxRearWait, p.rearWait);
        p.wait = resting ? p.wait + 1 : 0;
        p.maxWait = Math.max(p.maxWait, p.wait);
        const stride = u.stats.radius * 1.25;
        const value = resting && [[0, 1], [-.7, .7], [.7, .7], [-1, 0], [1, 0]].some(([x, y]) => {
          const q = { x: u.x + x * stride, y: u.y + y * stride * direction };
          return nearby.some(e => distance(q, e) <= distance(u, e) + 1) &&
            b.terrain.canMove(u, q, u.stats.radius) &&
            bodyPathClear(u, q, b.index, true, u, true, b.configuration.rules.balance.softCollision);
        });
        p.opportunity = value ? p.opportunity + 1 : 0;
        p.maxOpportunity = Math.max(p.maxOpportunity, p.opportunity);
        if (resting) {
          const reason = u.movementWait ?? (order?.reason === "blocked" && order.row === 3 ?
            "shoulder search/claims" : order?.reason ?? (order ? "route/role" : "march or no local order"));
          p.reason.set(reason, (p.reason.get(reason) ?? 0) + 1);
        }
      } else { p.opportunity = 0; p.wait = 0; p.rearWait = 0; }
      Object.assign(p, { x: u.x, y: u.y, heading: u.heading, dx, dy, delta });
    }
    for (const team of [0, 1] as const) {
      const overlap = [...active[team].values()].some(directions => directions.has("left") && directions.has("right"));
      continuous[team] = overlap ? continuous[team] + 1 : 0;
      if (overlap) both[team]++;
      longest[team] = Math.max(longest[team], continuous[team]);
    }
  }
  session.dispose();
  return { first, firstPlan, beforeContactOrders, walls, teams: [0, 1].map(team => ({
    team, beforeWidth: round(beforeWidth[team]), addedWidth: round(beforeWidth[team] - span(starts[team])),
    launch: Object.fromEntries(Object.entries(launch[team]).map(([k, v]) => [k, v.size])),
    hit: Object.fromEntries(Object.entries(hit[team]).map(([k, v]) => [k, v.size])),
    bothSeconds: round(both[team] / b.hz), longestBothSeconds: round(longest[team] / b.hz),
    forwardWing: forwardWing[team].size, wingHit: wingHit[team].size, turns: turns[team], reversals: reversals[team],
    packedPct: round(100 * packedSamples[team] / (depthSamples[team] || 1)),
    idle: units.filter(u => u.team === team && previous[u.id].maxWait >= 20 && !hitBy.has(u.id)).map(u => ({
      id: u.id, squad: u.squad, wait: previous[u.id].maxWait, rearWait: previous[u.id].maxRearWait,
      opportunity: previous[u.id].maxOpportunity,
      cause: [...previous[u.id].reason].sort((a, b) => b[1] - a[1])[0]?.[0],
    })),
    missed: units.filter(u => u.team === team && previous[u.id].maxOpportunity >= 20).map(u => ({
      id: u.id, ticks: previous[u.id].maxOpportunity,
    })),
  })) };
}

it.each(["A", "E"] as const)("reproduces A.2's pre-contact orders and sustained waits: %s", key => {
  const a2 = trace(twoRankScenario(key));
  console.info("A2_WRAP_TRACE", JSON.stringify({ key, ...a2 }));
  expect(a2.beforeContactOrders).toBeGreaterThan(0);
  expect(a2.walls).toBe(0);
});

it("only changes the AI, with an identical original E and an isolated width-only E2 comparison", () => {
  const { frontline, ...rules } = contactWrapConfiguration.rules;
  const prior = { ...twoRankPlaytestConfiguration.rules, frontline };
  expect({ ...rules, frontline }).toEqual(prior);
  expect(contactWrapConfiguration.limits).toEqual(twoRankPlaytestConfiguration.limits);
  expect(contactWrapConfiguration.movement).toEqual(twoRankPlaytestConfiguration.movement);
  expect(contactWrapScenario("E", true)).toEqual(twoRankScenario("E"));
  const old = new ScenarioBattle(contactWrapScenario("E", true));
  const compact = contactWrapScenario("E"), wideInput = contactWrapScenario("E2");
  const wide = new ScenarioBattle(wideInput);
  expect(wideInput.armies.map(army => army.progress)).toEqual(compact.armies.map(army => army.progress));
  expect(wideInput.armies[1].positions).not.toEqual(compact.armies[1].positions);
  expect(Object.values(wideInput.armies[1].positions).map(p => p.y)).toEqual(
    Object.values(compact.armies[1].positions).map(p => p.y));
  expect(wide.battle.store.units.map(u => u.stats)).toEqual(old.battle.store.units.map(u => u.stats));
  for (const session of [old, wide]) session.dispose();
});

it("tracks the sides of the local enemy body line without allowing a deep rear approach", () => {
  const enemy = (x: number, y: number) => ({ x, y, stats: { radius: 5 } } as Soldier);
  const outline = contactEnvelope([enemy(0, 0), enemy(5, -10), enemy(10, -22), enemy(0, -60)],
    { x: 0, y: -1 }, { x: 1, y: 0 }, 5)!;
  expect(outline.bandAt({ x: 0, y: -21 }).right).toBeGreaterThan(outline.bandAt({ x: 0, y: 0 }).right);
  expect(outline.accepts({ x: 22, y: -22 })).toBe(true);
  expect(outline.accepts({ x: 22, y: -40 })).toBe(false);
  expect(outline.accepts({ x: 10, y: -22 })).toBe(false);
});

it.each(["A", "E", "E2"] as const)("compares actual movement, wait IDs and both sides' attack directions: %s", key => {
  const baseline = trace(contactWrapScenario(key, true)), play = trace(contactWrapScenario(key));
  console.info("A3_WRAP_TRACE", JSON.stringify({ key, baseline, play }));
  expect(play.first.every(tick => tick > 0)).toBe(true);
  expect(play.beforeContactOrders).toBe(0);
  expect(play.walls).toBe(0);
  expect(play.teams.every(team => team.hit.front > 0)).toBe(true);
  if (key === "A") {
    expect(play.teams.every((team, i) => team.addedWidth < baseline.teams[i].addedWidth &&
      team.missed.length < baseline.teams[i].missed.length)).toBe(true);
  }
  if (key === "E") {
    expect(play.teams[1].bothSeconds).toBeGreaterThan(baseline.teams[1].bothSeconds + 1);
    expect(play.teams.every((team, i) => team.idle.length < baseline.teams[i].idle.length)).toBe(true);
  }
});

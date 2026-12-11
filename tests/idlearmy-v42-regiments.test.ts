import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { contactWrapScenario } from "../src/idlearmy/data/contact-wrap-scenarios";
import { regimentScenario } from "../src/idlearmy/data/regiment-scenarios";
import { supportScenario, type SupportCase } from "../src/idlearmy/data/support-scenarios";
import { deployments, tacticalScenario, type DeploymentComparison } from "../src/idlearmy/data/tactical-scenarios";
import { angleDelta } from "../src/battle-core/movement-policy";
import { infantryArmy } from "../src/idlearmy/data/support-scenarios";

const direction = (u: { x: number; y: number; team: number }, v: { x: number; y: number }) => {
  const dx = u.x - v.x, dy = u.y - v.y;
  return Math.abs(dx) > Math.abs(dy) * 1.1 ? (dx < 0 ? "left" : "right") :
    dy * (u.team === 0 ? 1 : -1) < 0 ? "rear" : "front";
};

export function observe(input: BattleScenario, ticks = 440) {
  const session = new ScenarioBattle(input), b = session.battle;
  const units = b.store.units;
  const squads = Array.from(new Set(units.map(u => u.squad))).map(id => ({
    id, team: units.find(u => u.squad === id)!.team, first: 0, hits: 0, attackers: new Set<number>(),
    front: 0, left: 0, right: 0, rear: 0, idle: 0, eliminated: 0, contact: 0, samples: 0,
    turns: 0, reversals: 0, idleReasons: new Map<string, number>(), shapes: [] as number[],
  }));
  const squadsById = new Map(squads.map(s => [s.id, s]));
  const occupied = new Map<number, { target: number; tick: number }>();
  const strikes = new Set<string>();
  const starts = new Map<number, number[]>();
  const multi = [0, 0], triple = [0, 0], continuous = [0, 0], longest = [0, 0];
  let walls = 0, duplicateHit = 0;
  const trace: unknown[] = [];
  const initial = units.map(u => ({ x: u.x, y: u.y }));
  const entered = new Set<number>(), exited = new Set<number>();
  const maxFiles = new Map<number, number>();
  let egressWidth = 0;
  const previousTurn = new Map<number, number>();
  const previousMotion = new Map<number, { x: number; y: number }>();
  const matchups = new Map<string, { first: number; last: number; hits: number; ids: Set<number> }>();
  b.events.subscribe(e => {
    if (e.sourceId === null || e.targetId === null) return;
    const u = b.store.get(e.sourceId), v = b.store.get(e.targetId);
    if (!u || !v) return;
    if (e.type === "attackStarted") {
      const times = starts.get(u.id) ?? [];
      times.push(b.tick);
      starts.set(u.id, times);
    }
    if (e.type !== "attackHit" || e.amount <= 0) return;
    const token = [e.attackId, e.sourceId, e.targetId].join(":");
    if (strikes.has(token)) duplicateHit++;
    strikes.add(token);
    const side = direction(u, v);
    const squad = squadsById.get(u.squad)!;
    squad[side]++;
    squad.first ||= b.tick;
    squad.hits++;
    squad.attackers.add(u.id);
    occupied.set(u.id, { target: v.id, tick: b.tick });
    const pairing = `${u.squad}:${v.squad}`;
    const match = matchups.get(pairing) ?? { first: b.tick, last: b.tick, hits: 0, ids: new Set<number>() };
    match.hits++;
    match.last = b.tick;
    match.ids.add(u.id);
    matchups.set(pairing, match);
  });
  while (b.tick < ticks && b.acceptsCommands) {
    const previous = units.map(u => ({ x: u.x, y: u.y, heading: u.heading }));
    session.applyCurrentCommands();
    b.step();
    for (const s of squads) if (!s.eliminated && !units.some(u => u.squad === s.id && u.hp > 0)) s.eliminated = b.tick;
    const active = [new Set<string>(), new Set<string>()];
    const orders = new Map((b.describeContactLine() ?? []).map(order => [order.id, order]));
    for (const [i, u] of units.entries()) {
      if (u.hp <= 0) continue;
      if (!b.terrain.canMove(previous[i], u, u.stats.radius)) walls++;
      const squad = squadsById.get(u.squad)!;
      if (!squad.contact && b.index.nearby(u.x, u.y, b.terrain.attackRange(u), u.team === 0 ? 1 : 0).some(v =>
        v.hp > 0 && Math.hypot(u.x - v.x, u.y - v.y) <= b.terrain.attackRange(u) + v.stats.radius &&
        b.terrain.canAttack(u, v, false))) squad.contact = b.tick;
      squad.samples++;
      if (!u.moving && u.attackAt < 0 && u.cooldown <= b.time) {
        squad.idle++;
        const reason = u.movementWait ?? orders.get(u.id)?.reason ?? "no active order";
        squad.idleReasons.set(reason, (squad.idleReasons.get(reason) ?? 0) + 1);
      }
      const turn = angleDelta(u.heading, previous[i].heading);
      if (turn * (previousTurn.get(u.id) ?? 0) < -.01) squad.turns++;
      previousTurn.set(u.id, turn);
      const move = { x: u.x - previous[i].x, y: u.y - previous[i].y };
      const last = previousMotion.get(u.id);
      if (last && move.x * last.x + move.y * last.y < -.16) squad.reversals++;
      previousMotion.set(u.id, move);
      if (input.scene.terrain === "bridge") {
        const file = b.terrain.passages?.goals.get(u.id);
        if (file) maxFiles.set(u.squad, Math.max(maxFiles.get(u.squad) ?? 0, file.files));
        if (u.y >= 485 && u.y <= 635) entered.add(u.id);
        if (entered.has(u.id) && (initial[i].y > 635 ? u.y < 485 - u.stats.radius : u.y > 635 + u.stats.radius))
          exited.add(u.id);
      }
      const locked = occupied.get(u.id);
      const target = locked && b.store.get(locked.target);
      if (locked && target && target.hp > 0 && b.tick - locked.tick <= Math.ceil((u.stats.interval + .1) * b.hz) &&
          Math.hypot(u.x - target.x, u.y - target.y) <= b.terrain.attackRange(u) + target.stats.radius + 1 &&
          b.terrain.canAttack(u, target, false)) active[u.team].add(direction(u, target));
    }
    for (const team of [0, 1]) {
      const wings = active[team].has("left") && active[team].has("right");
      if (wings) multi[team]++;
      if (wings && active[team].has("front")) triple[team]++;
      continuous[team] = wings ? continuous[team] + 1 : 0;
      longest[team] = Math.max(longest[team], continuous[team]);
    }
    if (input.scene.terrain === "bridge") {
      const crossing = units.filter(u => u.team === 0 && u.hp > 0 && exited.has(u.id) && u.y < 485 - u.stats.radius);
      if (crossing.length >= 6) egressWidth = Math.max(egressWidth,
        Math.max(...crossing.map(u => u.x + u.stats.radius)) - Math.min(...crossing.map(u => u.x - u.stats.radius)));
    }
    if (b.tick % 40 === 0) trace.push(squads.map(s => {
      const live = units.filter(u => u.squad === s.id && u.hp > 0);
      const center = (k: "x" | "y") => live.reduce((v, u) => v + u[k], 0) / live.length;
      if (live.length) s.shapes.push(Math.round(Math.max(...live.map(u => Math.hypot(u.x - center("x"), u.y - center("y"))))));
      return [s.id, live.length, live.length ? Math.round(center("x")) : null, live.length ? Math.round(center("y")) : null];
    }));
  }
  const result = { walls, duplicateHit, tick: b.tick, multi, triple, longest, trace,
    matchups: Object.fromEntries([...matchups].map(([key, { ids, ...match }]) => [key, { ...match, attackers: ids.size }])),
    squads: squads.map(({ attackers, idleReasons, ...s }) =>
      ({ ...s, attackers: attackers.size, idleReasons: Object.fromEntries(idleReasons) })),
    casualties: [0, 1].map(team => units.filter(u => u.team === team && u.hp <= 0).length),
    passage: { entered: entered.size, exited: exited.size, files: Object.fromEntries(maxFiles), egressWidth: Math.round(egressWidth) },
    cadence: [0, 1].map(team => Math.min(...units.filter(u => u.team === team).flatMap(u =>
      (starts.get(u.id) ?? []).slice(1).map((n, i) => n - starts.get(u.id)![i])))),
    positions: units.map(u => [u.id, u.x, u.y, u.hp, u.heading, u.target, u.attackAt]) };
  session.dispose();
  return result;
}

it("keeps the A.3 battle unchanged with only one squad per side", () => {
  expect(observe(regimentScenario("A"), 220)).toEqual(observe(contactWrapScenario("A"), 220));
});

it("B.3 keeps single-formation inputs and 1-speed actions identical to A.3", () => {
  expect(observe(tacticalScenario("A"), 220)).toEqual(observe(tacticalScenario("A", "baseline"), 220));
});

it("B.3 preserves the original E deployment and measures both teams across the full cadence", () => {
  const inputs = [tacticalScenario("E", "baseline"), tacticalScenario("E"), tacticalScenario("E", "latest", true)];
  for (const input of inputs) expect(input.armies).toEqual(contactWrapScenario("E").armies);
  const [baseline, latest, fast] = inputs.map(input => observe(input));
  console.info("B3_PRESSURE", JSON.stringify([baseline, latest, fast].map(({ positions: _positions, ...r }) => r)));
  for (const result of [latest, fast]) {
    const [lead, left, right] = result.squads.filter(s => s.team === 1);
    expect(left.left).toBeGreaterThan(10);
    expect(right.right).toBeGreaterThan(10);
    expect(result.triple[1]).toBeGreaterThan(80);
    expect(result.longest[1]).toBeGreaterThan(20);
    expect(Math.max(left.first, right.first)).toBeLessThan(lead.eliminated);
    expect(result.duplicateHit).toBe(0);
  }
  expect(fast.cadence).toEqual([15, 15]);
});

it("B.3 yields distinct opening routes and engagements for four equal 126-role deployments", () => {
  const keys = Object.keys(deployments) as DeploymentComparison[];
  const inputs = keys.map(key => tacticalScenario("layout", "latest", false, key));
  for (const input of inputs) {
    expect(input.armies.map(a => a.progress)).toEqual(inputs[0].armies.map(a => a.progress));
    expect(input.armies[1]).toEqual(inputs[0].armies[1]);
    expect(input.scene).toEqual(inputs[0].scene);
    expect(input.seed).toBe(inputs[0].seed);
  }
  const results = inputs.map(input => observe(input, 340));
  console.info("B3_DEPLOYMENTS", JSON.stringify(results.map(({ positions: _positions, ...r }, i) => ({ deployment: keys[i], ...r }))));
  for (const result of results) {
    expect(result.positions).toHaveLength(126);
    expect(result.walls).toBe(0);
    expect(result.squads.every(s => s.attackers >= 5)).toBe(true);
  }
  expect(new Set(results.map(result => JSON.stringify(Object.entries(result.matchups).map(([pair, hit]) =>
    [pair, hit.first]).sort()))).size).toBe(4);
  const firstTargets = (r: typeof results[number], source: number) => Object.entries(r.matchups)
    .filter(([key]) => key.startsWith(`${source}:`)).sort((a, b) => a[1].first - b[1].first)[0][0];
  expect([0, 1, 2].map(id => firstTargets(results[1], id))).toEqual(["0:3", "1:4", "2:5"]);
}, 15_000);

it("B.3 runs the existing bridge approach, with hard obstacle and side bounds", () => {
  const input = tacticalScenario("narrow");
  const result = observe(input, 480);
  console.info("B3_PASSAGE", JSON.stringify({ ...result, positions: undefined }));
  expect(result.walls).toBe(0);
  expect(result.passage.entered).toBeGreaterThan(20);
  expect(result.squads.some(s => s.team === 0 && s.hits >= 5)).toBe(true);
  expect(result.squads.some(s => s.team === 1 && s.hits >= 5)).toBe(true);
});

it("B.3 compresses before a tighter opening and resumes combat beyond it", () => {
  const base = tacticalScenario("narrow");
  const input: BattleScenario = { ...base, commands: [{ type: "testBlockers", tick: 0, obstacles: [
    { x: 395, y: 520, width: 60, height: 57 }, { x: 505, y: 520, width: 60, height: 57 },
  ] }], armies: [infantryArmy("blue", [[480, 676, 20]]), infantryArmy("red", [[480, 170, 10]])] };
  const result = observe(input, 530);
  console.info("B3_EGRESS", JSON.stringify({ ...result, positions: undefined }));
  expect(result.walls).toBe(0);
  expect(result.passage.files[0]).toBe(2);
  expect(result.passage.exited).toBeGreaterThan(5);
  expect(result.passage.egressWidth).toBeGreaterThan(50);
  expect(result.squads[0].hits).toBeGreaterThan(10);
});

it.each<SupportCase>(["breakthrough", "threatened", "reserves", "pressure"])("B.2 observes actual movement and attacks: %s", key => {
  const previous = supportScenario(key, "previous"), input = supportScenario(key);
  expect(input.armies).toEqual(previous.armies);
  const baseline = observe(previous);
  const result = observe(input);
  console.info("B2_TRACE", key, JSON.stringify([baseline, result].map(({ positions: _positions, ...r }) => r)));
  expect(result.walls).toBe(0);
  expect(result.duplicateHit).toBe(0);
  const meet = (from: number, to: number) => result.matchups[`${from}:${to}`];
  if (key === "breakthrough") {
    expect(result.squads[3].eliminated).toBeGreaterThan(0);
    expect(meet(0, 5).first).toBeGreaterThan(result.squads[3].eliminated);
    expect(meet(0, 5).first).toBeLessThan(baseline.matchups["0:5"].first);
    expect(meet(0, 5).attackers).toBeGreaterThan(4);
    expect(meet(0, 4).last).toBeGreaterThan(meet(0, 5).first);
  } else if (key === "threatened") {
    expect(meet(0, 2).first).toBeGreaterThan(meet(0, 1).first);
    expect(meet(0, 1).last - meet(0, 2).first).toBeGreaterThan(80);
    expect(meet(0, 2).attackers).toBeGreaterThan(3);
  } else if (key === "reserves") {
    expect(meet(0, 2).first).toBeLessThan(result.squads[1].eliminated);
    expect(meet(0, 2).attackers).toBeGreaterThan(5);
    expect(meet(0, 1).last).toBeGreaterThan(meet(0, 2).first);
  } else {
    expect(result.squads.map(s => s.hits)).toEqual(baseline.squads.map(s => s.hits));
    expect(result.triple).toEqual(baseline.triple);
  }
});

it.each(["E", "E2"] as const)("uses unchanged %s deployments and measures whole-formation pressure", key => {
  const inputs = [contactWrapScenario(key), regimentScenario(key), regimentScenario(key, true)];
  for (const input of inputs) expect(input.armies).toEqual(inputs[0].armies);
  const base = inputs.map(input => new ScenarioBattle(input));
  expect(base[1].battle.store.units.map(u => u.stats)).toEqual(base[0].battle.store.units.map(u => u.stats));
  base[2].battle.store.units.forEach((u, i) => {
    const stats = base[1].battle.store.units[i].stats;
    expect(u.stats).toEqual({ ...stats, interval: stats.interval / 1.15 });
  });
  base.forEach(session => session.dispose());
  const results = inputs.map(input => observe(input));
  console.info("B1_TRACE", key, JSON.stringify(results.map(({ positions: _positions, ...result }) => result)));
  for (const result of results) {
    expect(result.walls).toBe(0);
    expect(result.duplicateHit).toBe(0);
  }
  const [old, normal, fast] = results;
  for (const result of [normal, fast]) {
    const [lead, ...wings] = result.squads.filter(s => s.team === 1);
    expect(wings.every(s => s.first > lead.first && (lead.eliminated === 0 || s.first < lead.eliminated))).toBe(true);
    expect(wings[0].left).toBeGreaterThan(10);
    expect(wings[1].right).toBeGreaterThan(10);
    expect(result.longest[1]).toBeGreaterThan(20);
  }
  const rearIdle = (r: typeof old) => r.squads.slice(2).reduce((sum, s) => sum + s.idle, 0);
  expect(rearIdle(normal)).toBeLessThan(rearIdle(old));
  expect(fast.cadence).toEqual([15, 15]);
  expect(normal.cadence).toEqual(old.cadence);
  if (key === "E2") expect(normal.triple[1]).toBeGreaterThan(old.triple[1]);
});

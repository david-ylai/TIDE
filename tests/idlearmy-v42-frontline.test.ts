import { expect, it } from "vitest";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { frontlineScenario, frontlineScenarios } from "../src/idlearmy/data/frontline-scenarios";
import { combatQualityConfiguration, frontlineConfiguration as config } from "../src/idlearmy/battle/runtime";
import type { GameplayEvent } from "../src/battle-core/events";
import { assertPlayable, makeBattle, xy } from "./fixtures/idlearmy-movement";

const evidence = (section: string, value: unknown) => console.info(`V42B_${section} ${JSON.stringify(value)}`);

function observe(input: BattleScenario, time = 400) {
  const session = new ScenarioBattle(input);
  const b = session.battle;
  const counts: Record<string, { starts: number; hits: number; wait: Set<number>; legal: Set<number>; samples: number; attackers: Set<number> }> = {};
  const row = (n: string) => counts[n] ??= { starts: 0, hits: 0, wait: new Set(), legal: new Set(), samples: 0, attackers: new Set() };
  const records = new Map<number, { row: string; id: number }>();
  const participants = new Set<number>();
  const fills = new Map<string, { at: number; arrival?: number; source: string | undefined; id: number; line: number; slot: number; loss?: number }>();
  const losses = new Map<string, number>();
  const history: object[] = [];
  const facts: GameplayEvent[] = [];
  let illegal = 0, displacement = 0;
  const inlet = new Set<number>();
  let simultaneous = false, passageOrders = 0;
  const origins = b.store.units.map(xy);
  // Physical depth bands are measured from living bodies, not inferred from assignment.
  const physicalRow = (id: number) => {
    const u = b.store.require(id), dir = u.team === 0 ? 1 : -1;
    const line = b.describeContactLine()?.find(o => o.id === id);
    const reference = b.squads[line?.lineSquad ?? u.squad];
    const front = Math.min(...reference.members.map(i => b.store.require(i)).filter(v => v.hp > 0).map(v => v.y * dir));
    const pitch = u.stats.radius * 2 + 2;
    return Number.isFinite(front) ? Math.max(1, Math.floor((u.y * dir - front + pitch / 2) / pitch) + 1) : 1;
  };
  const unsubscribe = b.events.subscribe(e => {
    if (e.type === "death" && e.targetId !== null) {
      const dead = b.store.require(e.targetId);
      losses.set(`${dead.squad}:${dead.slotIndex}`, e.tick);
      facts.push(e);
    }
    if (e.sourceId === null || b.store.get(e.sourceId)?.team !== 0) return;
    if (e.type === "attackStarted") {
      const at = String(physicalRow(e.sourceId));
      records.set(e.attackId, { row: at, id: e.sourceId });
      participants.add(e.sourceId);
      row(at).starts++;
      row(at).attackers.add(e.sourceId);
      facts.push(e);
    }
    if (e.type === "attackHit" && e.attackId !== null) {
      const strike = records.get(e.attackId);
      if (strike) row(strike.row).hits++;
      facts.push(e);
    }
  });
  session.applyCurrentCommands();
  for (let t = 0; t < time && b.acceptsCommands; t++) {
    session.advance();
    assertPlayable(b);
    for (const u of b.store.units) if (u.hp > 0) {
      if (!b.terrain.canMove(origins[u.id], u, u.stats.radius)) illegal++;
      displacement = Math.max(displacement, Math.hypot(u.x - origins[u.id].x, u.y - origins[u.id].y));
      origins[u.id] = xy(u);
      if (u.team === 0 && u.y >= 504 && u.y <= 590) inlet.add(u.id);
    }
    const plan = b.describeContactLine() ?? [];
    passageOrders = Math.max(passageOrders, b.terrain.passages?.goals.size ?? 0);
    if (new Set(b.store.units.filter(u => !u.team && u.hp > 0 && u.y >= 504 && u.y <= 590).map(u => u.squad)).size > 1)
      simultaneous = true;
    expect(new Set(plan.filter(x => x.role === "rank" || x.role === "fill").map(x => `${x.lineSquad}:${x.slot}`)).size)
      .toBe(plan.filter(x => x.role === "rank" || x.role === "fill").length);
    for (const entry of plan) {
      const unit = b.store.require(entry.id);
      if (unit.team !== 0 || unit.hp <= 0) continue;
      if (entry.role === "fill" && entry.slot !== undefined) {
        const key = `${entry.lineSquad}:${entry.slot}:${entry.id}`;
        const fill = fills.get(key) ?? { at: b.tick, source: unit.formationId, id: unit.id, line: entry.lineSquad,
          slot: entry.slot, loss: losses.get(`${entry.lineSquad}:${entry.slot}`) };
        if (Math.hypot(unit.x - entry.point.x, unit.y - entry.point.y) <= unit.stats.radius) fill.arrival ??= b.tick;
        fills.set(key, fill);
      }
      if (t % 4) continue;
      const r = row(String(physicalRow(entry.id)));
      const legal = b.index.nearby(unit.x, unit.y, unit.stats.range, 1).some(enemy => enemy.hp > 0 &&
        Math.hypot(unit.x - enemy.x, unit.y - enemy.y) <= unit.stats.range + enemy.stats.radius &&
        b.terrain.canAttack(unit, enemy, false));
      if (legal) r.legal.add(unit.id);
      else if (!unit.moving) r.wait.add(unit.id);
      r.samples++;
    }
    if (t % 20 === 0)
      history.push({ tick: b.tick, squads: b.squads.map(s => ({ ...xy(s), heading: b.regimentalFormation.commands.get(s.regimentId!)?.heading })),
        roles: plan.reduce<Record<string, number>>((a, x) => ({ ...a, [x.role]: (a[x.role] ?? 0) + 1 }), {}),
        blue: b.store.units.filter(u => !u.team && u.hp > 0).map(u => [u.id, +u.x.toFixed(2), +u.y.toFixed(2), +u.hp.toFixed(2)]) });
  }
  unsubscribe();
  const ranks = Object.fromEntries(Object.entries(counts).map(([k, r]) => [k, { ...r, wait: [...r.wait], legal: [...r.legal], attackers: [...r.attackers] }]));
  const evidenceFills = [...fills.values()].filter(x => x.arrival !== undefined).map(x => ({
    ...x, wait: x.arrival! - (x.loss ?? x.at),
    attacksDuring: facts.filter(e => e.type === "attackHit" && e.tick >= (x.loss ?? x.at) && e.tick <= x.arrival!).length,
    deathsDuring: facts.filter(e => e.type === "death" && e.tick >= (x.loss ?? x.at) && e.tick <= x.arrival!).length,
  }));
  return { b, ranks, facts, participants, history, fills: evidenceFills, attempts: [...fills.values()], illegal, displacement,
    inlet: inlet.size, simultaneous, passageOrders };
}

it.each(Object.keys(frontlineScenarios) as (keyof typeof frontlineScenarios)[])("R045–R049 runs Sandbox preset %s on actual terrain", preset => {
  const input = frontlineScenario(preset);
  const r = observe(input);
  const original = new Map(r.b.armies.flatMap(a => a.formations.flatMap(f => f.units.map(u => [u.id, [a.id, f.progress.id]] as const))));
  const eligible = input.armies[0].progress.formations.reduce((sum, f) => sum + f.soldierCount + 1, 0);
  evidence("scene", { preset, tick: r.b.tick, alive: r.b.store.alive, dead: r.b.store.dead, ranks: r.ranks,
    displacement: r.displacement, illegal: r.illegal, participants: [r.participants.size, eligible],
    fills: r.fills, attempts: r.attempts.length, attacks: r.facts.filter(f => f.type === "attackHit").length,
    inlet: r.inlet, simultaneous: r.simultaneous, passageOrders: r.passageOrders });
  evidence("trace", { preset, positions: r.history, combat: r.facts.slice(0, 18).map(e => [e.tick, e.sourceId, e.targetId, e.type, e.amount]) });
  expect(r.b.configuration.rulesVersion).toBe(input.rulesVersion);
  expect(r.illegal).toBe(0);
  expect(r.participants.size).toBeGreaterThan(0);
  expect(r.history.some(h => "roles" in h && "rank" in (h.roles as object))).toBe(true);
  expect(r.ranks["1"].hits).toBeGreaterThan(0);
  expect(r.ranks["2"].hits).toBeGreaterThan(0);
  if (preset === "frontline") {
    expect(r.ranks["3"].hits).toBeGreaterThan(0);
    expect(r.history.some(h => "roles" in h && "outer" in (h.roles as object))).toBe(true);
  }
  if (preset === "frontlineLoss")
    expect(r.fills.some(f => f.loss !== undefined && f.slot < 6 && f.wait >= 0)).toBe(true);
  if (preset === "frontlineNarrow" || preset === "frontlineWide") {
    expect(r.inlet).toBeGreaterThan(0);
    expect(r.passageOrders).toBe(0);
    expect(r.simultaneous).toBe(preset === "frontlineWide");
  }
  for (const u of r.b.store.units) expect([u.armyId, u.formationId]).toEqual(original.get(u.id));
});

it("R049 compares one, two, and three same-kind formations including an actual open-side extension", () => {
  const input = frontlineScenario("frontlineSupport");
  const all = input.armies[0];
  const outputs = [1, 2, 3].map(count => {
    const subset = all.progress.formations.slice(0, count);
    const blue = { progress: { ...all.progress, formations: subset }, positions: Object.fromEntries(
      subset.map(f => [f.id, all.positions[f.id]]),
    ) };
    const r = observe({ ...input, armies: [blue, input.armies[1]] });
    return { count, participants: r.participants.size, total: subset.reduce((sum, f) => sum + f.soldierCount + 1, 0),
      supported: r.fills.filter(f => f.source !== `line-${f.line}`), illegal: r.illegal,
      extension: r.history.some(h => "roles" in h && "extension" in (h.roles as object)) };
  });
  expect(outputs.every(r => r.illegal === 0)).toBe(true);
  expect(outputs[1].participants).toBeGreaterThan(outputs[0].participants);
  expect(outputs[2].extension).toBe(true);
  expect(outputs[1].extension).toBe(false);
  evidence("support", outputs);
});

it("R045/R047 keeps the fourth and fifth ranks local while actual rear bodies make lateral adjustments", () => {
  const b = makeBattle([{ x: 480, y: 640, kind: "spearman", count: 25, advanced: true }],
    [{ x: 480, y: 470, count: 25, advanced: true }], { configuration: config,
      profile: s => ({ ...s, hp: 250, damage: 1 }),
    });
  const left = b.armies[0].formations[0], startX = new Map(left.units.map(u => [u.id, u.x]));
  const group = b.squads[0], rear = new Set<number>();
  let farthest = 0, deviations = 0, advance = Infinity, adjustment = 0, attackTicks = 0;
  for (let t = 0; t < 140; t++) {
    b.step();
    assertPlayable(b);
    const targets = b.armies[1].formations[0].units.filter(u => u.hp > 0);
    const enemyRear = Math.min(...targets.map(u => u.y));
    for (const plan of b.describeContactLine() ?? []) {
      const u = b.store.require(plan.id);
      if (u.team !== 0 || u.hp <= 0) continue;
      if (u.attackAt >= 0) attackTicks++;
      farthest = Math.max(farthest, Math.abs(u.x - group.x));
      if (plan.role !== "outer") continue;
      rear.add(u.id);
      advance = Math.min(advance, u.y - enemyRear);
      deviations = Math.max(deviations, Math.abs(u.x - plan.point.x));
      adjustment = Math.max(adjustment, Math.abs(u.x - startX.get(u.id)!));
      expect(plan.row).toBeGreaterThanOrEqual(4);
      expect(u.formationId).toBe(left.progress.id);
    }
  }
  expect(rear.size).toBeGreaterThan(4);
  expect(adjustment).toBeGreaterThan(2);
  expect(attackTicks).toBeGreaterThan(0);
  expect(farthest).toBeLessThan(65);
  expect(advance).toBeGreaterThan(0);
  evidence("rearRanks", { rear: [...rear], attackTicks, farthest, physicalDistanceFromEnemyRear: advance, deviations, adjustment });
});

it("R049 and R048 the second same-kind formation fills a genuine vacancy of the leading formation without changing ownership", () => {
  const b = makeBattle([{ x: 480, y: 620, kind: "spearman", count: 20 }, { x: 480, y: 685, kind: "spearman", count: 20 }],
    [{ x: 480, y: 510, count: 20 }], { configuration: config, stationaryRed: true,
      profile: (s, side) => ({ ...s, hp: 120, damage: side ? 0.8 : 1.5 }),
    });
  for (let i = 0; i < 75 && !b.describeContactLine()?.some(o => o.role === "reserve"); i++) b.step();
  const [lead, backup] = b.armies[0].formations;
  const facts: GameplayEvent[] = [];
  b.events.subscribe(e => facts.push(e));
  expect((b.describeContactLine() ?? []).some(o => o.role === "reserve")).toBe(true);
  const front = new Set(lead.soldiers.filter(u => u.slotY === 0).map(u => u.slotIndex!));
  // Stage an isolated loss of front and rear regulars; retain the officer so
  // this verifies coordinated support independently of enemy damage balance.
  for (const u of lead.soldiers) b.store.hurt(u, u.hp, b.time);
  const loss = b.tick;
  const origins = b.store.units.map(xy);
  let entry: { id: number; slot: number; assignment: number; arrival: number; x: number; y: number } | undefined;
  const requested = new Map<string, number>();
  const stationed = backup.soldiers.map(xy);
  for (let i = 0; i < 160 && !entry; i++) {
    b.step();
    assertPlayable(b);
    for (const u of b.store.units) if (u.hp > 0) {
      expect(b.terrain.canMove(origins[u.id], u, u.stats.radius)).toBe(true);
      origins[u.id] = xy(u);
    }
    for (const plan of b.describeContactLine() ?? []) {
      if (plan.role !== "fill" || plan.lineSquad !== 0 || !front.has(plan.slot!)) continue;
      const u = backup.soldiers.find(s => s.id === plan.id);
      if (!u || u.hp <= 0) continue;
      const key = `${u.id}:${plan.slot}`;
      if (!requested.has(key)) requested.set(key, b.tick);
      expect(u.formationId).toBe(backup.progress.id);
      const origin = stationed[backup.soldiers.indexOf(u)];
      if (Math.hypot(u.x - plan.point.x, u.y - plan.point.y) <= u.stats.radius &&
          Math.hypot(u.x - origin.x, u.y - origin.y) > u.stats.radius * 2)
        entry = { id: u.id, slot: plan.slot!, assignment: requested.get(key)!, arrival: b.tick, ...xy(u) };
    }
  }
  expect(lead.officer.hp).toBeGreaterThan(0);
  expect(entry?.arrival).toBeGreaterThan(loss);
  expect(entry?.arrival).toBeGreaterThanOrEqual(entry!.assignment);
  evidence("supportFrontGap", { loss, entry, formation: backup.progress.id,
    attacks: facts.filter(e => e.type === "attackHit").length, deaths: facts.filter(e => e.type === "death").length });
});

it("R048 lets actual enemies use a gap when the surviving formation cannot reach it", () => {
  const b = makeBattle([{ x: 480, y: 600, count: 20 }], [{ x: 480, y: 495, count: 20 }],
    { configuration: config, profile: s => ({ ...s, hp: 200, damage: 1 }) });
  for (let i = 0; i < 70 && !b.describeContactLine()?.some(o => o.lineSquad === 0); i++) b.step();
  const aliveBlue = b.armies[0].formations[0];
  const originalLine = Math.min(...aliveBlue.units.map(u => u.y));
  const survivor = aliveBlue.soldiers.at(-1)!;
  const originalGap = { x: 480, y: originalLine };
  for (const u of aliveBlue.units) if (u !== survivor) b.store.hurt(u, u.hp, b.time);
  // A single deep body not assigned to a reachable slot cannot act like an
  // invisible wall at the original line.
  const loss = b.tick;
  let passed = 0;
  for (let i = 0; i < 95; i++) {
    b.step();
    assertPlayable(b);
    passed = Math.max(passed, b.armies[1].formations[0].units.filter(u => u.hp > 0 &&
      Math.abs(u.x - originalGap.x) < 32 && u.y > originalGap.y + u.stats.radius).length);
  }
  expect(passed).toBeGreaterThan(0);
  evidence("openGap", { loss, originalGap, passed, defender: survivor.id, position: xy(survivor) });
});

it.each([config, combatQualityConfiguration])("R050 officer changes route and approach at equal counts ($rulesVersion)", configuration => {
  const walls = [{ x: 0, y: 505, width: 405, height: 65 }, { x: 555, y: 505, width: 405, height: 65 }];
  const run = (officerLost: boolean) => {
    const b = makeBattle([{ x: 440, y: 680 }, { x: 500, y: 680 }], [{ x: 462, y: 390 }, { x: 552, y: 386 }],
      { configuration, seed: 5 });
    expect(b.changeTestBlockers(walls)).toBe(true);
    const unit = b.armies[0].formations[1];
    const dead = officerLost ? unit.officer : unit.soldiers[0];
    b.store.hurt(dead, dead.hp, 0);
    for (let i = 0; i < 40; i++) { b.step(); assertPlayable(b); }
    const squad = b.squads[1], command = b.regimentalFormation.commands.get(squad.regimentId!)!;
    const route = b.terrain.navigation.debugRoutes().find(r => r.key === `formation:${squad.id}`);
    expect(route?.points.slice(1).every((p, i) => b.terrain.canMove(route.points[i], p, route.clearance!))).toBe(true);
    return { seed: b.seed, live: b.store.alive[0], target: command.targetSquad, angle: command.heading,
      center: xy(squad), route: route?.points, searches: b.terrain.navigation.searches };
  };
  const commanded = run(false), fallback = run(true);
  expect(commanded.live).toBe(fallback.live);
  expect(commanded.target).not.toBe(fallback.target);
  expect(Math.hypot(commanded.center.x - fallback.center.x, commanded.center.y - fallback.center.y)).toBeGreaterThan(8);
  expect(commanded.route).not.toEqual(fallback.route);
  evidence("officerRoute", { commanded, fallback });
});

it.each([config, combatQualityConfiguration])("R051 combat and movement continue after officer loss; redeployment is full ($rulesVersion)", configuration => {
  const input = { ...frontlineScenario("frontlineSupport"),
    configurationVersion: configuration.version, rulesVersion: configuration.rulesVersion };
  const loss = { ...input, commands: [{ type: "officerDown", tick: 20, armyId: "blue", formationId: "line-0" }] } satisfies BattleScenario;
  const intact = observe(input, 175), fallback = observe(loss, 175);
  const a = fallback.b.armies[0].formations[0];
  const formerlyDead = a.officer.id;
  expect(a.officer.hp).toBe(0);
  expect(a.commandMode).toBe("fallback");
  expect(fallback.facts.some(e => e.type === "attackHit" && e.tick > 20 &&
    e.sourceId !== null && a.soldiers.some(u => u.id === e.sourceId))).toBe(true);
  expect(fallback.facts.filter(e => e.type === "attackHit" && e.tick > 20 && e.sourceId === formerlyDead)).toHaveLength(0);
  const samples = fallback.history as { tick: number; blue: [number, number, number][]; roles: Record<string, number> }[];
  const first = samples.find(s => s.tick > 20)!.blue.find(u => u[0] === a.soldiers[0].id);
  expect(samples.some(s => s.tick > 40 && s.blue.some(u => u[0] === first?.[0] && Math.abs(u[2] - first[2]) > 7))).toBe(true);
  const reserve = (r: ReturnType<typeof observe>) => (r.history as typeof samples).reduce((sum, s) => sum + (s.roles.reserve ?? 0), 0);
  expect(reserve(intact)).toBeGreaterThan(reserve(fallback));
  const restarted = new ScenarioBattle(input).battle.armies[0].formations[0];
  expect(restarted.progress).toEqual(a.progress);
  expect(restarted.units).toHaveLength(a.units.length);
  expect(restarted.units.every(u => u.hp === u.stats.hp)).toBe(true);
  evidence("officerLoss", { reserveIntact: reserve(intact), reserveFallback: reserve(fallback),
    aliveAfter: fallback.b.store.alive[0], restored: restarted.units.length });
});

it.each([false, true])("R052 tests injected tie policies independently of HP weighting (draw=%s)", draw => {
  const b = makeBattle([{ x: 450, y: 680 }], [{ x: 450, y: 300 }], { configuration: config,
    profile: s => ({ ...s, speed: 0, range: 0 }), policies: draw ? { resolveTie: () => "draw" } : {},
  });
  for (let i = 0; i < 2400; i++) b.step();
  expect(b.result).toMatchObject({ resolution: draw ? "draw" : "unresolved", remainingPower: [11, 11], reason: "timeLimit" });
  evidence("ties", b.result);
});

it("R052 separates optional prototype early elimination from the standard 120-second deadline", () => {
  const run = (early: boolean) => {
    const b = makeBattle([{ x: 450, y: 600, kind: "archer" }], [{ x: 450, y: 475, kind: "archer" }],
      { configuration: config, profile: (s, side) => ({ ...s, speed: 0, damage: side ? 0 : 200 }), policies: { stopOnElimination: early } });
    b.armies.forEach(side => side.formations[0].soldiers.forEach(u => b.store.hurt(u, u.hp, 0)));
    for (let i = 0; i < 50 && !b.result; i++) b.step();
    return b;
  };
  const early = run(true), standard = run(false);
  expect(early.result).toMatchObject({ reason: "elimination", winnerArmyId: "blue" });
  expect(standard.store.alive[1]).toBe(0);
  expect(standard.result).toBeNull();
  evidence("elimination", { early: early.result, standardAt50: standard.result });
});

it("R052 simultaneous lethal arrows settle once after both impacts using injectable tie policy", () => {
  const b = makeBattle([{ x: 450, y: 600, kind: "archer" }], [{ x: 450, y: 475, kind: "archer" }], {
    configuration: config, profile: s => ({ ...s, speed: 0, damage: 200 }),
    policies: { stopOnElimination: true, resolveTie: (reason) => {
      expect(reason).toBe("elimination");
      return "draw";
    } },
  });
  b.armies.forEach(side => {
    const { officer, soldiers } = side.formations[0];
    soldiers.forEach(u => b.store.hurt(u, u.hp, 0));
    Object.assign(officer, { x: 450, thinkAt: 0, cooldown: 0 });
  });
  const facts: GameplayEvent[] = [];
  b.events.subscribe(e => facts.push(e));
  for (let i = 0; i < 100 && !b.result; i++) b.step();
  expect(b.result).toMatchObject({ reason: "elimination", resolution: "draw", remainingPower: [0, 0] });
  expect(facts.filter(e => e.type === "death").map(e => e.tick)).toEqual([b.tick, b.tick]);
  expect(facts.filter(e => e.type === "projectileLaunched")).toHaveLength(2);
  expect(facts.filter(e => e.type === "battleSettled")).toHaveLength(1);
  const size = facts.length;
  b.step();
  expect(facts).toHaveLength(size);
  evidence("simultaneous", { result: b.result, tick: b.tick, deathTicks: facts.filter(e => e.type === "death").map(e => e.tick) });
});

it.each([
  [config.rulesVersion, 5, 17.5, "red", config], [config.rulesVersion, 7, 24.5, "blue", config],
  [combatQualityConfiguration.rulesVersion, 5, 17.5, "red", combatQualityConfiguration],
] as const)("R052 compares absolute power at 120 seconds (%s, small army power %s)", (_version, bluePower, remaining, winner, configuration) => {
  const b = makeBattle([{ x: 350, y: 800 }], [{ x: 530, y: 300, count: 20 }], { configuration,
    profile: (s) => ({ ...s, speed: 0, range: 0, damage: 0 }), basePower: (side) => side ? 1 : bluePower,
  });
  const attacker = b.armies[0].formations[0];
  for (const u of attacker.units.slice(4)) b.store.hurt(u, u.hp, 0);
  b.store.hurt(attacker.officer, attacker.officer.hp * 0.5, 0);
  b.store.hurt(b.armies[1].formations[0].officer, b.armies[1].formations[0].officer.hp * 0.5, 0);
  const records: GameplayEvent[] = [];
  b.events.subscribe(e => records.push(e));
  for (let i = 0; i < 2399; i++) b.step();
  expect(b.result).toBeNull();
  expect(b.powers).toEqual([remaining, 20.5]);
  b.step();
  expect(b.result).toMatchObject({ winnerArmyId: winner, reason: "timeLimit", seconds: 120, remainingPower: [remaining, 20.5] });
  expect(records.filter(e => e.type === "battleSettled")).toHaveLength(1);
  const length = records.length;
  b.step();
  expect(records).toHaveLength(length);
  expect(b.tick).toBe(2400);
  expect(() => b.store.hurt(attacker.officer, 1, b.time)).toThrow("closed battle");
  evidence("timeout", { alive: b.store.alive, result: b.result });
});

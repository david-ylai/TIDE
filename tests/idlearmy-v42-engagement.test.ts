import { expect, it } from "vitest";
import type { Rect, Soldier, UnitKind } from "../src/battle-core/domain";
import type { GameplayEvent } from "../src/battle-core/events";
import { firstEngagementConfiguration as configuration } from "../src/idlearmy/battle/runtime";
import { FixedStepClock } from "../src/battle-core/clock";
import { makeBattle, tickTrace, xy } from "./fixtures/idlearmy-movement";

function arena(kind: UnitKind, x: number, y: number, walls: Rect[] = [], options: { damage?: number; live?: number } = {}) {
  const b = makeBattle([{ x: 475, y: 690, kind }], [{ x: 475, y: 400 }], { configuration,
    profile: (s, side) => ({ ...s, radius: 5, speed: 0, damage: side ? 0 : options.damage ?? s.damage }),
  });
  const source = b.armies[0].formations[0].officer;
  const targets = b.armies[1].formations[0].soldiers.slice(0, options.live ?? 1);
  const retained = new Set([source, ...targets].map(u => u.id));
  for (const u of b.store.units) if (!retained.has(u.id)) b.store.hurt(u, u.hp, 0);
  Object.assign(source, { x: 480, y: 610 });
  targets.forEach((t, i) => Object.assign(t, { x: x + 24 * i, y }));
  expect(b.changeTestBlockers(walls)).toBe(true);
  const facts: GameplayEvent[] = [];
  b.events.subscribe(e => facts.push(e));
  return { b, source, targets, facts };
}

const attacks = (facts: GameplayEvent[], source: Soldier) => facts.filter(e =>
  e.sourceId === source.id && (e.type === "attackStarted" || e.type === "attackHit" || e.type === "attackCancelled" || e.type === "projectileLaunched"));

const note = (id: string, data: unknown) => console.info(`V42A_${id} ${JSON.stringify(data)}`);
function record(facts: readonly GameplayEvent[]) {
  return facts.map(e => ({ type: e.type, at: e.tick, source: e.sourceId, target: e.targetId, amount: e.amount,
    attack: "attackId" in e ? e.attackId : undefined, impact: "impactId" in e ? e.impactId : undefined }));
}

it("R038 selects an exposed target instead of a nearer target behind a solid wall", () => {
  const { b, targets, source, facts } = arena("archer", 480, 500,
    [{ x: 471, y: 538, width: 18, height: 12 }], { live: 3 });
  Object.assign(targets[1], { x: 550, y: 480 });
  Object.assign(targets[2], { x: 510, y: 370 });
  tickTrace(b, 70, () => null);
  expect(attacks(facts, source).filter(e => e.type === "attackStarted").map(e => e.targetId)).toContain(targets[1].id);
  expect(attacks(facts, source).every(e => e.targetId === targets[1].id)).toBe(true);
  expect(targets[0].hp).toBe(targets[0].stats.hp);
  expect(targets[2].hp).toBe(targets[2].stats.hp);
  expect(targets[1].hp).toBeLessThan(targets[1].stats.hp);
  note("R038", { source: source.id, targets: targets.map(t => ({ id: t.id, ...xy(t), hp: t.hp })), events: record(attacks(facts, source)) });
});

it("R039/R040 does not release a shot at an enemy that leaves weapon range during wind-up", () => {
  const { b, targets, source, facts } = arena("archer", 480, 492, [], { live: 2 });
  const [leaves, next] = targets;
  for (let t = 0; t < 20 && source.attackAt < 0; t++) b.step();
  const started = attacks(facts, source).find(e => e.type === "attackStarted");
  expect(started?.targetId).toBe(leaves.id);
  // Stage the target's departure between wind-up and release, not during flight.
  leaves.y = 380;
  tickTrace(b, 80, () => null);
  const events = attacks(facts, source);
  expect(events.filter(e => e.type === "attackCancelled" && e.targetId === leaves.id)).toHaveLength(1);
  expect(events.some(e => e.targetId === leaves.id && e.type === "projectileLaunched")).toBe(false);
  expect(events.some(e => e.targetId === next.id && e.type === "attackHit")).toBe(true);
  expect(leaves.hp).toBe(leaves.stats.hp);
  note("R039_departure", record(events));
});

it("R040 enforces highland elevation for pikes and uses the existing legal long downhill arc for bows", () => {
  const build = (kind: UnitKind, y: number, destination: number) => {
    const b = makeBattle([{ x: 765, y: 405, kind }], [{ x: 765, y: 660 }], { configuration,
      scene: { terrain: "highland", highlandId: "single-rear", world: { ...configuration.rules.maps.legacy, width: 1700 } },
      profile: (s, side) => ({ ...s, speed: 0, radius: 5, damage: side ? 0 : s.damage }),
    });
    const source = b.armies[0].formations[0].officer, target = b.armies[1].formations[0].officer;
    for (const u of b.store.units) if (u.id !== source.id && u.id !== target.id) b.store.hurt(u, u.hp, 0);
    Object.assign(source, { x: 765, y });
    Object.assign(target, { x: 765, y: destination });
    const facts: GameplayEvent[] = [];
    b.events.subscribe(e => facts.push(e));
    tickTrace(b, 40, () => null);
    return { b, source, target, events: attacks(facts, source) };
  };
  const across = build("spearman", 525, 555), level = build("spearman", 525, 495), downhill = build("archer", 405, 660);
  expect(across.b.terrain.elevation(across.source)).toBe(1);
  expect(across.b.terrain.elevation(across.target)).toBe(0);
  expect(across.events).toHaveLength(0);
  expect(level.events.some(e => e.type === "attackHit")).toBe(true);
  expect(downhill.b.terrain.attackRange(downhill.source)).toBe(downhill.source.stats.range + 160);
  expect(downhill.events.some(e => e.type === "attackHit")).toBe(true);
  note("R040_highland", { across: record(across.events), level: record(level.events), downhill: record(downhill.events) });
});

it("R037 follows a real march through acquisition, wind-up and recovery; control cancels and death is terminal", () => {
  const b = makeBattle([{ x: 480, y: 690 }], [{ x: 480, y: 510 }], { configuration,
    profile: s => ({ ...s, hp: 250, damage: 4 }),
  });
  const source = b.armies[0].formations[0].officer;
  const trace: object[] = [], facts: GameplayEvent[] = [];
  b.events.subscribe(e => facts.push(e));
  const sample = () => ({ at: b.tick, state: source.state, target: source.target, hp: source.hp, ...xy(source) });
  trace.push(sample());
  let winding = 0, controlled = false, recovered = false, terminal = false;
  for (let i = 0; i < 245; i++) {
    b.step();
    const latest = sample();
    if (source.state !== (trace.at(-1) as typeof latest).state) trace.push(latest);
    if (!controlled && source.state === "windingUp" && ++winding >= 2 &&
        facts.some(e => e.sourceId === source.id && e.type === "attackHit")) {
      source.control = { untilTick: b.tick + 8, immuneUntilTick: b.tick + 8 };
      controlled = true;
      expect(source.state).toBe("recovering");
      const x = source.x, y = source.y, at = b.tick;
      b.step();
      expect(source.attackAt).toBe(-1);
      expect(source.intendedTravel).toEqual({ x: 0, y: 0 });
      trace.push({ ...sample(), controlledSince: at, from: [x, y] });
    }
    if (!recovered && controlled && b.tick >= source.control!.untilTick && source.state === "windingUp") {
      recovered = true;
      expect(b.store.hurt(source, source.hp, b.time)).toBe(true);
      terminal = true;
      trace.push(sample());
    }
    if (terminal) {
      expect(source.state).toBe("dead");
      expect(source.attackAt).toBe(-1);
      expect(source.moving).toBe(false);
    }
  }
  const events = attacks(facts, source);
  expect(trace.map(t => (t as ReturnType<typeof sample>).state)).toEqual(expect.arrayContaining(["holding", "marching", "windingUp", "recovering", "dead"]));
  expect(controlled && recovered && terminal).toBe(true);
  expect(events.some(e => e.type === "attackCancelled")).toBe(true);
  expect(facts.some(e => e.type === "damage" && e.sourceId !== source.id && e.sourceId !== null &&
    b.store.get(e.sourceId)?.team === 0 && e.tick > Math.round(source.deathAt * b.hz))).toBe(true);
  note("R037", { transitions: trace, events: record(events) });
});

it("R039 retargets after a killed wind-up target without transferring its committed swing", () => {
  const { b, source, targets, facts } = arena("spearman", 470, 586, [], { live: 2 });
  const [first, next] = targets;
  for (let i = 0; i < 20 && source.attackAt < 0; i++) b.step();
  const started = attacks(facts, source).find(e => e.type === "attackStarted");
  expect(started?.targetId).toBe(first.id);
  b.store.hurt(first, first.hp, b.time);
  tickTrace(b, 64, () => null);
  const events = attacks(facts, source);
  if (started?.type !== "attackStarted") throw new Error("Expected committed swing");
  expect(events.filter(e => e.type === "attackCancelled" && e.attackId === started.attackId && e.targetId === first.id)).toHaveLength(1);
  expect(events.some(e => e.type === "attackHit" && e.attackId === started.attackId)).toBe(false);
  expect(events.filter(e => e.type === "attackStarted" || e.type === "attackHit").slice(1).every(e => e.targetId === next.id)).toBe(true);
  expect(next.hp).toBeLessThan(next.stats.hp);
  note("R039_death", record(events));
});

it("R039 retains a legal target while another enemy briefly becomes closer", () => {
  const { b, source, targets, facts } = arena("archer", 480, 500, [], { live: 2 });
  const [first, second] = targets;
  tickTrace(b, 19, () => null);
  expect(source.target).toBe(first.id);
  // Let the second legal target alternate between nearer and farther without dying or leaving range.
  for (let t = 0; t < 30; t++) {
    Object.assign(second, { x: 512, y: t % 2 ? 470 : 555 });
    b.step();
    expect(source.target).toBe(first.id);
  }
  expect(second.hp).toBe(second.stats.hp);
  expect(attacks(facts, source).every(e => e.targetId === first.id)).toBe(true);
  note("R039_lock", { target: first.id, competitor: second.id, events: record(attacks(facts, source)) });
});

it.each(["infantry", "spearman", "archer"] as const)("R040 compares actual strike distance, center plus target radius: %s", kind => {
  const range = configuration.rules.unitProfiles[kind].range;
  const inner = arena(kind, 480, 610 - range - 5);
  const outer = arena(kind, 480, 610 - range - 5.05);
  for (const { b } of [inner, outer]) tickTrace(b, 40, () => null);
  const hit = attacks(inner.facts, inner.source).find(e => e.type === "attackHit");
  expect(hit?.targetId).toBe(inner.targets[0].id);
  expect(attacks(outer.facts, outer.source)).toHaveLength(0);
  expect(outer.targets[0].hp).toBe(outer.targets[0].stats.hp);
  note("R040_boundary", { kind, range, radius: inner.targets[0].stats.radius, hit: hit?.tick, outside: range + 5.05 });
});

it.each(["infantry", "archer"] as const)("R040 a solid obstacle introduced after attack start cancels %s damage", kind => {
  const { b, source, targets, facts } = arena(kind, 480, kind === "archer" ? 460 : 591);
  const release = kind === "archer" ? "projectileLaunched" : "attackStarted";
  for (let i = 0; i < 35 && !facts.some(e => e.type === release && e.sourceId === source.id); i++) b.step();
  expect(facts.some(e => e.type === release && e.sourceId === source.id)).toBe(true);
  expect(b.changeTestBlockers([{ x: 468, y: kind === "archer" ? 520 : 599, width: 24, height: 2 }])).toBe(true);
  tickTrace(b, 55, () => null);
  const events = attacks(facts, source);
  expect(events.filter(e => e.type === "attackCancelled")).toHaveLength(1);
  expect(events.some(e => e.type === "attackHit")).toBe(false);
  expect(targets[0].hp).toBe(targets[0].stats.hp);
  note("R040_wall", { kind, events: record(events) });
});

it("R041 actual attack and flight timings match across 1x/2x/4x at equivalent ticks", () => {
  const outputs = ([1, 2, 4] as const).map(speed => {
    const { b, source, targets, facts } = arena("archer", 480, 465);
    const clock = new FixedStepClock(b.hz);
    clock.speed = speed;
    const hp: number[] = [];
    while (b.tick < 120) {
      clock.advance(1 / 60, () => {
        if (b.tick < 120) {
          b.step();
          hp.push(targets[0].hp);
        }
        return b.tick < 120;
      });
    }
    const events = attacks(facts, source);
    const starts = events.filter(e => e.type === "attackStarted");
    expect(starts.length).toBeGreaterThanOrEqual(4);
    for (const [i, start] of starts.entries()) {
      if (i) expect(start.tick - starts[i - 1].tick).toBeGreaterThanOrEqual(Math.ceil(source.stats.interval * b.hz));
      const launch = events.find(e => e.type === "projectileLaunched" && e.attackId === start.attackId);
      if (!launch) continue;
      expect(launch.tick - start.tick).toBe(Math.ceil(source.stats.windup * b.hz));
      const hit = events.find(e => e.type === "attackHit" && e.attackId === start.attackId);
      if (hit) expect(hit.tick).toBeGreaterThan(launch.tick);
    }
    return { hp, events: record(events) };
  });
  expect(outputs[1]).toEqual(outputs[0]);
  expect(outputs[2]).toEqual(outputs[0]);
  note("R041", outputs[0].events);
});

it("R043/R044 clamps lethal damage, skips a second same-tick hit and keeps dead soldiers out of motion and queries", () => {
  const b = makeBattle([{ x: 475, y: 620, kind: "spearman" }], [{ x: 475, y: 480 }], { configuration,
    profile: (s, side) => ({ ...s, speed: 0, radius: 5, damage: side ? 0 : 999, windup: 0.10, interval: 1 }),
  });
  const [blue, red] = b.armies;
  const shooters = [blue.formations[0].officer, blue.formations[0].soldiers[0]];
  const victim = red.formations[0].officer, sibling = red.formations[0].soldiers[0];
  const keep = new Set([...shooters, victim, sibling].map(u => u.id));
  for (const u of b.store.units) if (!keep.has(u.id)) b.store.hurt(u, u.hp, 0);
  shooters.forEach((s, i) => Object.assign(s, { x: 472 + 16 * i, y: 618, cooldown: 0, thinkAt: 0 }));
  Object.assign(victim, { x: 480, y: 595 });
  const facts: GameplayEvent[] = [];
  const progress = structuredClone(red.formations[0].progress);
  b.events.subscribe(e => facts.push(e));
  for (let i = 0; i < 24 && victim.hp > 0; i++) b.step();
  const position = xy(victim);
  // The broad phase may still contain this tick's item; exact seekers already exclude it.
  expect(b.index.nearest(shooters[0], 50)).toBeUndefined();
  b.step();
  tickTrace(b, 10, () => {
    expect(victim.hp).toBe(0);
    expect(victim.state).toBe("dead");
    expect(xy(victim)).toEqual(position);
    expect(b.index.nearby(victim.x, victim.y, 9, 1)).toEqual([]);
  });
  const damage = facts.filter(e => e.type === "damage" && e.targetId === victim.id);
  expect(damage.map(e => e.amount)).toEqual([victim.stats.hp]);
  expect(facts.filter(e => e.type === "death" && e.targetId === victim.id)).toHaveLength(1);
  expect(facts.find(e => e.type === "death" && e.targetId === victim.id)?.position).toEqual(position);
  expect(facts.some(e => e.type === "attackCancelled" && e.targetId === victim.id && e.tick === damage[0].tick)).toBe(true);
  expect(facts.filter(e => e.type === "attackStarted" && e.targetId === victim.id).map(e => e.tick)).toEqual([1, 1]);
  expect(sibling.hp).toBe(sibling.stats.hp);
  expect(red.formations[0].progress).toEqual(progress);
  note("R043_R044", { before: victim.stats.hp, after: victim.hp, sibling: sibling.hp, events: record(facts.filter(e => e.targetId === victim.id)) });
});

it.each([false, true])("R044 a released arrow survives source death but never damages a dead target (target dies=%s)", deadTarget => {
  const { b, source, targets, facts } = arena("archer", 480, 460);
  const [target] = targets;
  for (let i = 0; i < 32 && !facts.some(e => e.type === "projectileLaunched"); i++) b.step();
  const launch = facts.find(e => e.type === "projectileLaunched");
  expect(launch).toBeDefined();
  b.store.hurt(source, source.hp, b.time);
  if (deadTarget) b.store.hurt(target, target.hp, b.time);
  tickTrace(b, 30, () => null);
  const events = attacks(facts, source);
  const hit = events.find(e => e.type === "attackHit");
  if (deadTarget) {
    expect(events.filter(e => e.type === "attackCancelled")).toHaveLength(1);
    expect(hit).toBeUndefined();
    expect(facts.filter(e => e.type === "death" && e.targetId === target.id)).toHaveLength(1);
  } else {
    expect(hit?.tick).toBeGreaterThan(launch!.tick);
    expect(hit?.amount).toBeCloseTo(target.stats.hp - target.hp);
    expect(target.hp).toBeLessThan(target.stats.hp);
  }
  note("R044_projectile", { deadTarget, events: record(events) });
});

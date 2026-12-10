import { describe, expect, it } from "vitest";
import type { Soldier, TerrainKind } from "../src/battle-core/domain";
import type { GameplayEvent } from "../src/battle-core/events";
import { firstMovementConfiguration as defaultBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { assertPlayable, dist, makeBattle, tickTrace, xy } from "./fixtures/idlearmy-movement";

const lab = (overrides: typeof defaultBattleConfiguration.rules.terrains) => ({
  ...defaultBattleConfiguration, version: "v41-movement-test-only",
  rules: { ...defaultBattleConfiguration.rules, terrains: overrides },
});
const baseTerrains = defaultBattleConfiguration.rules.terrains;

describe("R020 playable battlefield bounds", () => {
  it.each([
    [-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, -1], [-1, 1], [1, 1],
  ])("keeps all discs in bounds with a crowded contact at direction (%i,%i)", (sx, sy) => {
    const battle = makeBattle([{ x: 480, y: 680 }], [{ x: 480, y: 320 }]);
    const units = battle.armies[0].formations[0].units;
    const red = battle.armies[1].formations[0].officer;
    const r = units[0].stats.radius, inset = r + 10;
    const { width, height } = battle.terrain.world;
    const border = {
      x: sx < 0 ? inset : sx > 0 ? width - inset : width / 2,
      y: sy < 0 ? inset : sy > 0 ? height - inset : height / 2,
    };
    const inward = { x: -sx, y: -sy };
    const across = { x: -inward.y, y: inward.x };
    for (let i = 0; i < 5; i++) {
      const q = i === 0 ? 0 : 5 + (i % 2) * 2;
      const tangent = i === 0 ? 0 : (i - 2.5) * 1.25;
      Object.assign(units[i], {
        x: border.x + inward.x * q + across.x * tangent,
        y: border.y + inward.y * q + across.y * tangent,
        cooldown: Infinity, control: { untilTick: 4, immuneUntilTick: 4 },
      });
    }
    Object.assign(red, {
      x: border.x + inward.x * 11, y: border.y + inward.y * 11,
      // Queue a real windup to hit even at a corner with multiple friendly blockers.
      attackAt: 0.05, attackTarget: units[0].id, cooldown: Infinity,
    });
    const events: GameplayEvent[] = [];
    battle.events.subscribe(e => events.push(e));
    const trace = tickTrace(battle, 12, () => units.slice(0, 5).map(xy));
    expect(events.some(e => e.type === "damage" && e.sourceId === red.id && e.targetId === units[0].id)).toBe(true);
    expect(events.some(e => e.type === "knockback" && e.targetId === units[0].id)).toBe(true);
    expect(trace.some(({ sample }) => JSON.stringify(sample) !== JSON.stringify(trace[0].sample))).toBe(true);
    expect(battle.store.alive[0] + battle.store.alive[1]).toBe(22);
  });

  it("checks the legal sides of a wall joined to the outer clearance", () => {
    const configuration = lab({
      ...baseTerrains,
      plains: { ...baseTerrains.plains, obstacles: [{ x: 19.1, y: 200, width: 200, height: 140 }] },
    });
    const battle = makeBattle([{ x: 480, y: 680 }], [{ x: 480, y: 320 }], { configuration });
    const [edge, pusher] = battle.armies[0].formations[0].units;
    // Both centers start legal near the edge. A local, sub-unit contact push enters the wall.
    const x = edge.stats.radius + 10;
    const y = 200 - edge.stats.radius - 0.01;
    for (const [unit, offset] of [[edge, 0], [pusher, 6]] as const) {
      Object.assign(unit, { x, y: y - offset, control: { untilTick: 4, immuneUntilTick: 4 } });
    }
    assertPlayable(battle);
    battle.step();
    console.info("R020 seam first tick:", { tick: battle.tick, from: { x, y }, to: xy(edge), radius: edge.stats.radius });
    assertPlayable(battle);
    expect(dist(edge, { x, y })).toBeLessThan(1.5);
    tickTrace(battle, 11, () => xy(edge));
    expect(battle.store.alive).toEqual([11, 11]);
  });

  it("applies measurable knockback near the edge without crossing it", () => {
    const battle = makeBattle([{ x: 480, y: 680 }], [{ x: 480, y: 320 }]);
    const target = battle.armies[0].formations[0].officer;
    const attacker = battle.armies[1].formations[0].officer;
    const minimum = target.stats.radius + 10;
    const y = minimum + 2;
    Object.assign(target, { x: 480, y, control: { untilTick: 5, immuneUntilTick: 5 } });
    Object.assign(attacker, { x: 480, y: y + 10, attackAt: 0.05, attackTarget: target.id, cooldown: Infinity });
    const hits: number[] = [];
    battle.events.subscribe(e => {
      if (e.type === "knockback" && e.targetId === target.id) hits.push(e.amount);
    });
    const rows = tickTrace(battle, 6, () => xy(target));
    expect(hits).toHaveLength(1);
    expect(hits[0]).toBeGreaterThan(0);
    expect(rows[1].sample.y).toBeCloseTo(y - hits[0], 8);
    expect(rows[1].sample.y).toBeGreaterThanOrEqual(minimum);
    console.info("V41_TRACE_R020_KNOCKBACK", JSON.stringify({ minimum, hits, rows }));
  });
});

describe("R021 coordinated formation march", () => {
  it("advances four adjacent formations on both sides while a distant enemy remains out of local pursuit", () => {
    const battle = makeBattle(
      [{ x: 360, y: 850 }, { x: 590, y: 850 }],
      [{ x: 360, y: 240 }, { x: 590, y: 240 }],
    );
    const formations = battle.armies.flatMap(a => a.formations);
    const baseline = formations.map(f => ({ center: xy(f.center), units: f.units.map(xy) }));
    const trace = tickTrace(battle, 55, () => formations.map((f, i) => {
      const command = f.intent(battle.regimentalFormation.commands);
      const center = f.center;
      const dx = center.x - baseline[i].center.x, dy = center.y - baseline[i].center.y;
      return {
        ...xy(center), anchor: xy(battle.squads[i]), heading: command.heading, target: command.targetGroup,
        signedProgress: dy * (i < 2 ? -1 : 1),
        aligned: f.units.filter((u, j) => {
          const start = baseline[i].units[j];
          return (u.x - start.x) * dx + (u.y - start.y) * dy > 0;
        }).length,
        pursuing: f.units.filter(u => u.target >= 0 || u.movementIntent === "engaging").length,
      };
    }));
    const last = trace.at(-1)!.sample;
    expect(new Set(last.map(c => c.target)).size).toBe(4);
    for (const row of last) {
      expect(row.signedProgress).toBeGreaterThan(70);
      expect(row.aligned).toBe(11);
      expect(row.pursuing).toBe(0);
    }
    for (const entry of trace.slice(1)) {
      const rows = entry.sample;
      expect(rows.every(row => row.pursuing === 0)).toBe(true);
      expect(Math.abs(rows[1].anchor.x - rows[0].anchor.x)).toBeGreaterThan(150);
      expect(Math.abs(rows[3].anchor.x - rows[2].anchor.x)).toBeGreaterThan(150);
    }
    console.info("V41_TRACE_R021", JSON.stringify(trace));
  });
});

describe("R022 per-formation slots", () => {
  it.each([10, 20, 25])("keeps unique playable slots for %i soldiers plus their officer, then fills a loss", count => {
    const battle = makeBattle(
      [{ x: 460, y: 890, count, advanced: count === 25 }],
      [{ x: 460, y: 190 }], { stationaryRed: true },
    );
    const f = battle.armies[0].formations[0], squad = battle.squads[0];
    const slot = () => f.units.filter(u => u.hp > 0).map(u => ({
      id: u.id, slot: u.slotIndex, x: squad.x + u.slotX, y: squad.y + u.slotY,
      valid: battle.terrain.isFree({ x: squad.x + u.slotX, y: squad.y + u.slotY }, u.stats.radius) &&
        u.squad === squad.id && u.armyId === "blue" && u.formationId === f.progress.id &&
        squad.slots?.[u.slotIndex!]?.x === u.slotX && squad.slots[u.slotIndex!]?.y === u.slotY,
    }));
    const check = () => {
      const entries = slot();
      expect(entries.every(s => s.slot !== undefined && s.valid)).toBe(true);
      expect(new Set(entries.map(s => s.slot)).size).toBe(entries.length);
      expect(new Set(entries.map(s => `${s.x}:${s.y}`)).size).toBe(entries.length);
    };
    expect(f.units.length).toBe(count + 1);
    check();
    battle.step();
    const vacated = f.officer.slotIndex;
    battle.store.hurt(f.officer, f.officer.hp, battle.time);
    const fallen = f.soldiers.find(u => u.slotY === 0)!;
    battle.store.hurt(fallen, fallen.hp, battle.time);
    for (let tick = 0; tick < 40; tick++) {
      battle.step();
      check();
    }
    expect(f.commandMode).toBe("fallback");
    expect(slot()).toHaveLength(count - 1);
    expect(slot().some(s => s.slot === vacated)).toBe(true);
    console.info(`R022 ${count}+1:`, { tick: battle.tick, live: slot().length, vacated, remainingSlots: slot().map(s => s.slot) });
  });
});

function cohesion(battle: ReturnType<typeof makeBattle>, tracked: Soldier) {
  const f = battle.armies[0].formations[0], squad = battle.squads[0];
  const goal = (u: Soldier) => ({ x: squad.x + u.slotX, y: squad.y + u.slotY });
  const living = f.units.filter(u => u.hp > 0);
  return {
    unit: xy(tracked), anchor: xy(squad), center: xy(f.center), slot: goal(tracked),
    centerDistance: dist(tracked, f.center), slotError: dist(tracked, goal(tracked)),
    behind: living.filter(u => dist(u, goal(u)) > 8).length,
  };
}

describe("R023 soldiers regroup after turns and blocked movement", () => {
  it("changes direction when its shared target disappears and keeps its members with it", () => {
    const battle = makeBattle([{ x: 480, y: 860 }], [
      { x: 350, y: 280 }, { x: 740, y: 280 },
    ], { stationaryRed: true });
    const f = battle.armies[0].formations[0], unit = f.soldiers.at(-1)!;
    const capture = () => cohesion(battle, unit);
    const first = tickTrace(battle, 40, capture);
    expect(f.intent(battle.regimentalFormation.commands).targetGroup).toBe(1);
    for (const enemy of battle.armies[1].formations[0].units)
      battle.store.hurt(enemy, enemy.hp, battle.time);
    const second = tickTrace(battle, 72, capture);
    expect(f.intent(battle.regimentalFormation.commands).targetGroup).toBe(2);
    const before = first.at(-1)!.sample;
    const after = second.at(-1)!.sample;
    expect(before.unit.x).toBeLessThan(first[0].sample.unit.x - 8);
    expect(after.unit.x).toBeGreaterThan(before.unit.x + 20);
    expect(after.slotError).toBeLessThan(8);
    console.info("V41_TRACE_R023_TURN", JSON.stringify([...first, ...second.slice(1)]));
  });

  it("rejoins moving ranks when a temporary blocked rear member can move again", () => {
    const battle = makeBattle([{ x: 480, y: 900 }], [{ x: 480, y: 190 }], { stationaryRed: true });
    const unit = battle.armies[0].formations[0].soldiers.at(-1)!;
    // Suppress one rear member's movement for 28 ticks, without changing collision or positions.
    const releaseAt = 29;
    unit.control = { untilTick: releaseAt, immuneUntilTick: releaseAt };
    const trace = tickTrace(battle, 140, () => cohesion(battle, unit))
      .map(({ tick, sample }) => ({ tick, ...sample }));
    const blocked = trace[releaseAt - 1];
    expect(blocked.slotError).toBeGreaterThan(15);
    expect(blocked.behind).toBeGreaterThan(0);
    let largestStep = 0;
    for (let i = 1; i < trace.length; i++) {
      largestStep = Math.max(largestStep, dist(trace[i - 1].unit, trace[i].unit));
      expect(battle.terrain.canMove(trace[i - 1].unit, trace[i].unit, unit.stats.radius)).toBe(true);
    }
    expect(largestStep).toBeLessThan(unit.stats.speed / battle.hz + 2);
    const regather = trace.find(r => r.tick >= releaseAt && r.slotError <= 8 && r.behind === 0);
    console.info("R023 regroup:", { releaseAt, rejoinedAt: regather?.tick ?? null, blockedOffset: blocked.slotError, finalOffset: trace.at(-1)!.slotError, largestStep });
    console.info("V41_TRACE_R023_BLOCK", JSON.stringify(trace));
    expect(regather).toBeDefined();
  });

  it("walks around a solid obstacle and rejoins without crossing the obstacle segment", () => {
    const wall = { x: 470, y: 850, width: 20, height: 12 };
    const configuration = lab({ ...baseTerrains, plains: { ...baseTerrains.plains, obstacles: [wall] } });
    const battle = makeBattle([{ x: 480, y: 800 }], [{ x: 480, y: 190 }], { configuration, stationaryRed: true });
    const tracked = battle.armies[0].formations[0].soldiers.at(-1)!;
    Object.assign(tracked, { x: 480, y: 875 }); // Initial disruption; the simulation owns all later positions.
    const trace = tickTrace(battle, 165, () => cohesion(battle, tracked));
    expect(battle.terrain.canMove(trace[0].sample.unit, trace[0].sample.slot, tracked.stats.radius)).toBe(false);
    for (let i = 1; i < trace.length; i++) {
      const a = trace[i - 1].sample.unit, b = trace[i].sample.unit;
      expect(battle.terrain.canMove(a, b, tracked.stats.radius), `tick ${i}`).toBe(true);
      expect(dist(a, b)).toBeLessThan(tracked.stats.speed / battle.hz + 2);
    }
    const around = trace.find(({ sample: p }) => p.unit.y < wall.y - tracked.stats.radius);
    const rejoined = trace.find(({ sample: p }) => p.unit.y < wall.y && p.slotError <= 8 && p.behind === 0);
    console.info("R023 obstacle:", { clearedAt: around?.tick ?? null, rejoinedAt: rejoined?.tick ?? null });
    console.info("V41_TRACE_R023_OBSTACLE", JSON.stringify(trace));
    expect(around).toBeDefined();
    expect(rejoined).toBeDefined();
  });
});

describe("R025 simulation movement speed", () => {
  it("compares both profiles on one straight corridor using equal simulated time, then applies swamp speed", () => {
    // A distant bank prevents the cavalry flank order; it cannot obstruct the measured path.
    const remote = [{ x: 50, y: 550, width: 60, height: 120 }];
    const configuration = lab({
      ...baseTerrains, plains: { ...baseTerrains.plains, obstacles: remote },
      swamp: { ...baseTerrains.swamp, obstacles: remote },
    });
    const run = (terrain: TerrainKind, kind: "cavalry" | "infantry") => {
      const battle = makeBattle([{ x: 480, y: 610, kind, count: 20 }], [{ x: 480, y: 230, count: 20 }], { terrain, configuration, stationaryRed: true });
      const unit = battle.armies[0].formations[0].officer;
      const start = xy(unit);
      const trace = tickTrace(battle, 20, () => xy(unit));
      for (const row of trace) expect(row.sample.x).toBeCloseTo(start.x, 5);
      // Starting from the initial slot, the officer must track the anchor, not sprint toward a target.
      expect(unit.target).toBe(-1);
      return { terrain, kind, speed: unit.stats.speed, distance: dist(unit, start), trace };
    };
    const plainFoot = run("plains", "infantry"), plainHorse = run("plains", "cavalry");
    const mudFoot = run("swamp", "infantry"), mudHorse = run("swamp", "cavalry");
    expect(plainHorse.speed).toBeGreaterThan(plainFoot.speed);
    expect(plainHorse.distance).toBeGreaterThan(plainFoot.distance);
    expect(plainHorse.distance).toBeCloseTo(plainHorse.speed, 5);
    expect(plainFoot.distance).toBeCloseTo(Math.min(plainFoot.speed, configuration.rules.balance.squadAdvance), 5);
    const mudScale = baseTerrains.swamp.zones[0].speed;
    expect(mudHorse.distance / plainHorse.distance).toBeCloseTo(mudScale, 5);
    expect(mudFoot.distance / plainFoot.distance).toBeCloseTo(mudScale, 5);
    console.info("V41_TRACE_R025", JSON.stringify([plainFoot, plainHorse, mudFoot, mudHorse]));
  });
});

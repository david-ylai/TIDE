import { expect, it, vi } from "vitest";
import type { Point, Rect } from "../src/battle-core/domain";
import type { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { defaultBattleConfiguration as current, secondMovementConfiguration as previous } from "../src/idlearmy/battle/runtime";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";
import { createBattleKernel } from "../src/battle-core/kernel";
import { makeBattle, tickTrace, xy } from "./fixtures/idlearmy-movement";

const north = { x: 480, y: 375 }, south = { x: 480, y: 770 };
const channel = (width: number, center = 480): Rect[] => [
  { x: 0, y: 500, width: center - width / 2, height: 56 },
  { x: center + width / 2, y: 500, width: 960 - center - width / 2, height: 56 },
];
function configured(base: typeof current, obstacles: Rect[]) {
  const { rules } = base;
  return { ...base, rules: { ...rules, terrains: { ...rules.terrains, plains: { ...rules.terrains.plains, obstacles } } } };
}
function orders(b: ArmyBattle, goals: Point[]) {
  vi.spyOn(b.regimentalFormation, "update").mockImplementation(() => {
    for (const s of b.squads) if (goals[s.id])
      Object.assign(b.regimentalFormation.commands.get(s.regimentId!)!, {
        destination: goals[s.id], targetSquad: undefined, waiting: false,
      });
  });
}
const evidence = (id: string, value: unknown) => console.info(`V41C_${id} ${JSON.stringify(value)}`);

function flow(b: ArmyBattle, ticks: number, process?: () => void) {
  const old = b.store.units.map(xy), entered = new Map<number, number>();
  const passed = new Map<number, number>();
  let width = 0, stopped = 0, files = 0, illegal = 0, spreadAfter = 0, offset = 0, lagging = 0;
  const directions = b.squads.map(s => s.y > 556 ? -1 : 1);
  const trace = tickTrace(b, ticks, () => {
    process?.();
    const inside = new Map<number, { left: number; right: number }>();
    let transit = 0;
    for (const u of b.store.units) {
      if (u.hp <= 0) continue;
      if (!b.terrain.canMove(old[u.id], u, u.stats.radius)) illegal++;
      old[u.id] = xy(u);
      const dir = directions[u.squad];
      if (u.y >= 500 && u.y <= 556) {
        if (!entered.has(u.id)) entered.set(u.id, b.tick);
        const side = inside.get(u.squad) ?? { left: Infinity, right: -Infinity };
        side.left = Math.min(side.left, u.x - u.stats.radius);
        side.right = Math.max(side.right, u.x + u.stats.radius);
        inside.set(u.squad, side);
        if (u.moving) transit++;
      }
      if (entered.has(u.id) && (dir < 0 ? u.y < 500 - u.stats.radius : u.y > 556 + u.stats.radius) &&
          !passed.has(u.id)) passed.set(u.id, b.tick);
      files = Math.max(files, b.terrain.passages?.goals.get(u.id)?.files ?? 0);
    }
    if (inside.size && !transit) stopped++;
    width = Math.max(width, ...[...inside.values()].map(o => o.right - o.left));
    if (b.tick === ticks) {
      const completed = b.store.units.filter(u => u.hp > 0 && passed.has(u.id) && u.squad === 0);
      if (completed.length) spreadAfter = Math.max(...completed.map(u => u.x + u.stats.radius)) -
        Math.min(...completed.map(u => u.x - u.stats.radius));
      for (const u of completed) {
        const squad = b.squads[u.squad];
        const error = Math.hypot(squad.x + u.slotX - u.x, squad.y + u.slotY - u.y);
        offset = Math.max(offset, error);
        if (error > 8) lagging++;
      }
    }
    return b.squads.map(xy);
  }).filter(row => row.tick % 10 === 0);
  return { width, stopped, files, illegal, spreadAfter, offset, lagging, entered: [...entered], passed: [...passed], trace };
}

it.each([[10, 12, false], [20, 23, false], [25, 12, false], [25, 12, true]] as const)(
  "R033/R034 moves %i+1 through opening width %i and restores slots (casualties=%s)", (count, width, casualties) => {
  const form = [{ x: 480, y: 650, count, advanced: count > 20 }];
  const old = makeBattle(form, [], { configuration: configured(previous, channel(width)) });
  const now = makeBattle(form, [], { configuration: configured(current, channel(width)) });
  orders(old, [north]);
  orders(now, [north]);
  const oldStats = flow(old, 240);
  const down = now.armies[0].formations[0].officer;
  const fallen = now.armies[0].formations[0].soldiers.at(-1)!;
  const diagnostic: unknown[] = [];
  let killed = false;
  const stats = flow(now, 1300, () => {
    if (count === 10 && now.tick % 5 === 0 && now.tick < 240)
      diagnostic.push([now.tick, ...now.store.units.slice(0, 4).map(u => [xy(u), now.terrain.passages?.goals.get(u.id), u.heading])]);
    if (casualties && !killed && down.y < 550 && down.y > 502) {
      killed = now.store.hurt(down, down.hp, now.time);
      now.store.hurt(fallen, fallen.hp, now.time);
    }
  });
  const living = now.store.units.filter(u => u.hp > 0);
  expect(new Set(living.map(u => u.slotIndex)).size).toBe(living.length);
  expect(living.every(u => u.armyId === "blue" && u.formationId === "line-0")).toBe(true);
  evidence("columns", { count, width, killed, prior: oldStats, current: stats, diagnostic, remaining: living.map(u => [u.id, u.x, u.y, u.slotIndex]) });
  expect(killed).toBe(casualties);
  expect(oldStats.passed).toHaveLength(0);
  expect(stats.passed).toHaveLength(living.length);
  expect(stats.files).toBe(width === 12 ? 1 : 2);
  expect(stats.illegal).toBe(0);
  expect(stats.width).toBeLessThanOrEqual(width + 0.01);
  expect(stats.spreadAfter).toBeGreaterThan(width + 5);
  expect(stats.lagging).toBe(0);
  },
);

it("R033 uses a horizontal road measured from the actual opposing walls", () => {
  const obstacles = [{ x: 500, y: 0, width: 56, height: 474 }, { x: 500, y: 486, width: 56, height: 634 }];
  const b = makeBattle([{ x: 390, y: 480 }], [], { configuration: configured(current, obstacles) });
  orders(b, [{ x: 680, y: 480 }]);
  const entered = new Set<number>();
  tickTrace(b, 620, () => {
    for (const u of b.store.units) if (u.x >= 500 && u.x <= 556) entered.add(u.id);
  });
  expect(entered.size).toBe(11);
  expect(b.store.units.every(u => u.x > 600)).toBe(true);
});

it.each([false, true])("R033 shares a single road between two friendly formations (counterflow=%s)", reverse => {
  const b = makeBattle([{ x: 480, y: 629 }, { x: 480, y: reverse ? 410 : 760 }], [], {
    configuration: configured(current, channel(12)),
  });
  orders(b, [north, reverse ? south : north]);
  const stats = flow(b, 1000);
  evidence("traffic", { reverse, stats });
  expect(stats.illegal).toBe(0);
  expect(stats.passed).toHaveLength(22);
  const first = stats.passed.find(([id]) => id >= 11)?.[1] ?? 0;
  expect(first).toBeGreaterThan(Math.max(...stats.passed.filter(([id]) => id < 11).map(([, tick]) => tick)));
});

it("R033 respects a physically impossible opening and a real hostile blocker without bypassing combat", () => {
  const blocked = makeBattle([{ x: 480, y: 650 }], [], { configuration: configured(current, channel(8)) });
  orders(blocked, [north]);
  const impossible = flow(blocked, 160);
  expect(impossible.entered).toEqual([]);
  expect(impossible.illegal).toBe(0);

  const b = makeBattle([{ x: 480, y: 645 }], [{ x: 480, y: 390 }], {
    configuration: configured(current, channel(12)), stationaryRed: true,
    profile: stats => ({ ...stats, damage: 0 }),
  });
  orders(b, [north]);
  const defender = b.armies[1].formations[0].officer;
  Object.assign(defender, { x: 480, y: 525 });
  let contact = 0;
  b.events.subscribe(e => { if (e.type === "attackStarted" && e.targetId === defender.id) contact++; });
  const crossing = flow(b, 520, () => {
    if (b.tick === 170) {
      expect(b.store.units.filter(u => u.team === 0).every(u => u.y > defender.y)).toBe(true);
      b.store.hurt(defender, defender.hp, b.time);
    }
  });
  evidence("blocked", { impossible, crossing, contact });
  expect(contact).toBeGreaterThan(0);
  expect(crossing.passed).toHaveLength(11);
  expect(crossing.illegal).toBe(0);
});

it("R036 invalidates paths and unreachable results across close, detour, full seal and reopening", () => {
  const b = makeBattle([{ x: 620, y: 660 }, { x: 700, y: 660 }], [], { configuration: current });
  orders(b, [{ x: 640, y: 380 }, { x: 700, y: 380 }]);
  const start = [{ x: 0, y: 490, width: 410, height: 65 }, { x: 520, y: 490, width: 90, height: 65 }];
  expect(b.changeTestBlockers(start)).toBe(true);
  const state = () => ({
    tick: b.tick, revision: b.terrain.navigation.revision, searches: b.terrain.navigation.searches,
    routes: b.terrain.navigation.debugRoutes(), positions: b.squads.map(xy),
  });
  const staged = [state()];
  for (let i = 0; i < 10; i++) b.step();
  const before = state();
  expect(b.changeTestBlockers([...start, { x: 610, y: 490, width: 350, height: 65 }])).toBe(true);
  const routeIsLegal = () => b.terrain.navigation.debugRoutes().every(r =>
    r.points.slice(1).every((p, i) => b.terrain.canMove(r.points[i], p, r.clearance!)));
  expect(b.terrain.navigation.debugRoutes()).toEqual([]);
  b.step();
  expect(routeIsLegal()).toBe(true);
  const alternate = state();
  expect(alternate.routes.filter(r => r.points.length > 2)).toHaveLength(2);
  expect(alternate.searches - before.searches).toBe(2);
  expect(b.changeTestBlockers([{ x: 0, y: 490, width: 960, height: 65 }])).toBe(true);
  for (let i = 0; i < 12; i++) b.step();
  const sealed = state();
  expect(sealed.routes.every(r => !r.points.length)).toBe(true);
  expect(sealed.searches - alternate.searches).toBe(2);
  expect(b.changeTestBlockers(start)).toBe(true);
  tickTrace(b, 205, () => { expect(routeIsLegal()).toBe(true); return b.squads.map(xy); });
  const reopened = state();
  expect(reopened.positions.every(p => p.y < 460)).toBe(true);
  const moved = b.store.units.filter(u => u.y + u.stats.radius < 490).length;
  expect(moved).toBe(22);
  expect(b.changeTestBlockers(sealed.positions.map(p => ({ ...p, width: -1, height: 5 })))).toBe(false);
  const standing = b.store.units[0];
  expect(b.changeTestBlockers([{ x: standing.x, y: standing.y, width: 5, height: 5 }])).toBe(false);
  expect(b.terrain.navigation.revision).toBe(4);
  staged.push(before, alternate, sealed, reopened);
  evidence("dynamic", { staged, reopenedRoles: moved });
});

it("R035 distinguishes ineffective lateral motion from forward progress and bounds recovery attempts", () => {
  const b = makeBattle([{ x: 480, y: 650 }], [], { configuration: current });
  const u = b.store.units[0];
  const goal = { x: u.x, y: 480 };
  const { recoverBlockedMovement } = createBattleKernel(current.rules).movementRecovery;
  const startX = u.x;
  let retries = 0;
  for (let tenths = 0; tenths <= 200; tenths++) {
    u.x = startX + (tenths % 2 ? 5 : 0);
    if (recoverBlockedMovement(u, goal, b.index, b.terrain, tenths / 10)) retries++;
  }
  expect(retries).toBe(current.rules.balance.stuckMaxAttempts);
  const before = current.rules.balance.stuckMaxAttempts;
  expect(u.stuck?.attempts).toBe(before);
  u.y -= 30;
  expect(recoverBlockedMovement(u, goal, b.index, b.terrain, 20.1)).toBe(false);
  expect(u.stuck?.attempts).toBe(0);
  expect(recoverBlockedMovement(u, { x: -1, y: -1 }, b.index, b.terrain, 20.2)).toBe(false);
  expect(u.stuck).toBeUndefined();
  evidence("recovery", { lateralDistance: 1000, goalProgress: 0, retries, resumedForwardTravel: 30 });
});

it("R035 preserves actual friendly counterflow and measures lateral changes per moving tick and distance", () => {
  function run(configuration: typeof current) {
    const b = makeBattle([{ x: 345, y: 530, count: 20 }, { x: 615, y: 546, count: 20 }], [], { configuration });
    orders(b, [{ x: 640, y: 530 }, { x: 320, y: 546 }]);
    const previous = b.store.units.map(u => ({ ...xy(u), sign: 0 }));
    let active = 0, flips = 0, distance = 0, progress = 0, stalled = 0;
    tickTrace(b, 305, () => {
      let centerStep = 0;
      for (const u of b.store.units) {
        const state = previous[u.id], dx = u.x - state.x, dy = u.y - state.y;
        centerStep += Math.abs(dx);
        if (u.x > 445 && u.x < 515 && Math.hypot(dx, dy) > 0.15) {
          active++;
          distance += Math.hypot(dx, dy);
          progress += dx * (u.squad === 0 ? 1 : -1);
          if (Math.abs(dy) > 0.3) {
            const sign = Math.sign(dy);
            if (state.sign && sign !== state.sign) flips++;
            state.sign = sign;
          }
        }
        state.x = u.x;
        state.y = u.y;
      }
      if (b.tick >= 16 && centerStep / b.store.units.length < 0.25 &&
          b.store.units.some(u => Math.abs(u.x - (u.squad === 0 ? 640 : 320)) > 35)) stalled++;
    });
    const arrived = b.store.units.filter(u => u.squad === 0 ? u.x > 580 : u.x < 380).length;
    return { arrived, active, flips, distance, progress, stalled, flipsPer100Ticks: flips / active * 100,
      flipsPer100Distance: flips / distance * 100 };
  }
  const v2 = run(previous), v3 = run(current);
  evidence("counterflow", { v2, v3 });
  expect(v3.arrived).toBe(42);
  expect(v3.progress / v3.distance).toBeGreaterThan(0.5);
  expect(v3.flipsPer100Ticks).toBeLessThanOrEqual(v2.flipsPer100Ticks + 1);
});

it.each([10, 20])("R029 moving line still blocks direct traversal against %i+1 roles across its full width", count => {
  const b = makeBattle([{ x: 480, y: 677, count }], [
    { x: 432, y: 424 }, { x: 480, y: 424 }, { x: 528, y: 424 },
  ], { configuration: current, profile: stats => ({ ...stats, damage: 0 }) });
  const blue = b.store.units.filter(u => u.team === 0), screen = b.store.units.filter(u => u.team === 1);
  const bypassed = new Set<number>(), leaks = new Set<number>();
  let starts = 0, largestAdvance = 0;
  b.events.subscribe(e => { if (e.type === "attackStarted") starts++; });
  tickTrace(b, 162, () => {
    const left = Math.min(...screen.map(u => u.x - u.stats.radius));
    const right = Math.max(...screen.map(u => u.x + u.stats.radius));
    largestAdvance = Math.max(largestAdvance, Math.max(...screen.map(u => u.y)) - 424);
    for (const u of blue) {
      if (u.x + u.stats.radius < left || u.x - u.stats.radius > right) bypassed.add(u.id);
      const local = screen.filter(other => Math.abs(u.x - other.x) <= u.stats.radius + other.stats.radius);
      if (local.length && u.y + u.stats.radius < Math.min(...local.map(v => v.y - v.stats.radius)) &&
          !bypassed.has(u.id)) leaks.add(u.id);
    }
  });
  evidence("movingScreen", { count, starts, largestAdvance, leaks: [...leaks], sideBypass: [...bypassed] });
  expect(leaks.size).toBe(0);
  expect(largestAdvance).toBeGreaterThan(60);
  expect(starts).toBeGreaterThan(0);
});

it("R029 v3 cavalry can still ride around the hostile front and hit archers", () => {
  const raid = makeBattle([{ x: 620, y: 680, kind: "cavalry" }, { x: 480, y: 630 }],
    [{ x: 480, y: 455 }, { x: 490, y: 340, kind: "archer" }], { configuration: current });
  tickTrace(raid, 245, () => raid.squads.map(xy));
  evidence("raid", raid.statistics.cavalry[0]);
  expect(raid.statistics.cavalry[0].ridersHittingArchers).toBeGreaterThan(0);
});

it("R036 executes and reproduces test-only terrain edits from a versioned scenario", () => {
  const scenario = sandboxScenario("passage");
  const b = new ScenarioBattle(scenario);
  expect(b.advance()).toBe(true);
  expect(b.battle.terrain.navigation.revision).toBe(1);
  expect(b.dispatch({ type: "testBlockers", obstacles: [] })).toBe(true);
  const record = b.replayRecord();
  const copy = new ScenarioBattle(record.input);
  copy.advance();
  copy.applyCurrentCommands();
  expect(copy.battle.terrain.navigation.revision).toBe(2);
  expect(copy.battle.terrain.definition.obstacles).toEqual(b.battle.terrain.definition.obstacles);
  expect(copy.summary()).toEqual(b.summary());
});

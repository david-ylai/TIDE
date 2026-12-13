import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { mountedRoutingTrial } from "../src/idlearmy/battle/runtime";

function trace(stationary: boolean, fixed: boolean, reopenAt?: number) {
  const original = sandboxScenario("c38:K6F:latest");
  const input = fixed ? withBattleRules(original, mountedRoutingTrial) : original;
  const red = { ...prototypeArmy("red", [["shield", 25, 480, 365]]), holds: { "line-0": 52 } };
  const blockers = input.commands?.[0];
  const commands = reopenAt && blockers?.type === "testBlockers" ? [
    { ...blockers, obstacles: [...blockers.obstacles, { x: 453, y: 548, width: 54, height: 16 }] },
    { ...blockers, tick: reopenAt },
  ] : input.commands;
  const scenario = new ScenarioBattle(stationary ? { ...input, armies: [input.armies[0], red], commands } : input);
  const b = scenario.battle;
  const riders = b.store.units.filter(u => u.team === 0);
  const origins = new Map(riders.map(u => [u.id, u.y]));
  const entered = new Set<number>(), exited = new Set<number>(), queue = new Set<number>();
  let firstForward = 0, firstQueue = 0, firstFile = 0, firstEntry = 0, firstExit = 0, advanceBeforeEntry = 0;
  let impacts = 0, walls = 0, advancedBy120 = 0, maxFile = 0;
  b.events.subscribe(e => { if (e.type === "chargeImpact" && e.team === 0) impacts++; });
  while (b.acceptsCommands && b.tick < 520) {
    scenario.advance();
    for (const u of riders) {
      if (u.hp <= 0) continue;
      if (!b.terrain.canMove({ x: u.prevX, y: u.prevY }, u, u.stats.radius)) walls++;
      const step = origins.get(u.id)! - u.y;
      const order = b.terrain.passages?.goals.get(u.id);
      if (step > 2) firstForward ||= b.tick;
      if (order?.phase === "queue") {
        firstQueue ||= b.tick;
        queue.add(u.id);
      }
      if (order?.phase === "file") {
        firstFile ||= b.tick;
        maxFile = Math.max(maxFile, order.files);
      }
      if (step > 2 && b.tick <= 120) advancedBy120 = Math.max(advancedBy120, step);
      if (!firstEntry) advanceBeforeEntry = Math.max(advanceBeforeEntry, step);
      if (u.x - u.stats.radius >= 453 && u.x + u.stats.radius <= 507 &&
          u.y + u.stats.radius < 633 && u.y - u.stats.radius > 487) {
        firstEntry ||= b.tick;
        entered.add(u.id);
      }
      if (entered.has(u.id) && u.y + u.stats.radius < 487) {
        firstExit ||= b.tick;
        exited.add(u.id);
      }
    }
  }
  const result = { rule: b.configuration.rulesVersion, stationary, reopenAt, firstForward, firstQueue, firstFile, firstEntry, firstExit,
    entered: entered.size, exited: exited.size, queued: queue.size, maxFile, advancedBy120, advanceBeforeEntry,
    impacts, walls, tick: b.tick };
  console.info("C39-BRIDGE", JSON.stringify(result));
  scenario.dispose();
  return result;
}

it.each([false, true])("advances through the published K6 approach (stationary guard: %s)", stationary => {
  const before = trace(stationary, false), result = trace(stationary, true);
  expect(result.impacts + result.walls).toBe(0);
  if (stationary) {
    expect(result.maxFile).toBe(2);
    expect(result.firstFile).toBeGreaterThan(0);
    expect(result.firstEntry).toBeGreaterThan(result.firstFile);
    expect(result.firstExit).toBeGreaterThan(result.firstEntry);
    expect(result.exited).toBe(16);
  } else {
    expect(result.queued).toBeGreaterThan(0);
    expect(result.advancedBy120).toBeGreaterThan(before.advancedBy120 + 12);
  }
});

it("gets through once the closed K6 throat is opened", () => {
  const result = trace(true, true, 80);
  expect(result.firstExit).toBeGreaterThan(80);
  expect(result.exited).toBe(16);
  expect(result.impacts + result.walls).toBe(0);
});

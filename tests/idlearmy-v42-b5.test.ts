import { expect, it } from "vitest";
import { b4Scenario } from "../src/idlearmy/data/b4-scenarios";
import { auditFront } from "./fixtures/idlearmy-front-audit";
import { b5Scenario } from "../src/idlearmy/data/b5-scenarios";
import { FrontBearing } from "../src/battle-core/front-bearing";
import type { Soldier } from "../src/battle-core/domain";

it.each(["A", "E", "reinforce", "elite"] as const)("B.5-1 records B.4 at 140%% through the late battle: %s", key => {
  const { impacts, ...result } = auditFront(b4Scenario(key, "play"));
  console.info("B5_BASELINE", key, JSON.stringify({ ...result, hits: impacts.length }));
  expect(impacts.length).toBeGreaterThan(100);
  expect(result.walls + result.repeat).toBe(0);
}, 30_000);

it("B.5-2 turns on lost or materially shifted local contact but retains a noisy bearing", () => {
  const front = new FrontBearing({ reconsiderSeconds: .35, turnDot: .81 });
  const enemy = (id: number, squad: number, x: number, y: number) => ({ id, squad, x, y } as Soldier);
  const own = { x: 0, y: 0 }, north = { x: 0, y: -1 };
  expect(front.update(1, own, [enemy(1, 1, 0, -28)], north, 0).forward).toEqual(north);
  expect(front.update(1, own, [enemy(1, 1, 6, -28)], north, .4).forward).toEqual(north);
  const turned = front.update(1, own, [enemy(2, 2, 30, 0)], north, .45);
  expect(turned).toEqual({ forward: { x: 1, y: 0 }, changed: true });
  expect(front.update(1, own, [enemy(2, 2, 25, 20)], north, .5).forward).toEqual(turned.forward);
});

it("B.5-2 turns in the real elite late engagement and strikes around its local flanks", () => {
  const { impacts, ...next } = auditFront(b5Scenario("elite", "bearing"));
  console.info("B5_BEARING", JSON.stringify({ ...next, hits: impacts.length }));
  expect(next.walls + next.repeat).toBe(0);
  expect(next.axes.some(a => a.tick > 130 && Math.abs(a.to.x) > .8)).toBe(true);
  expect(impacts.some(a => a.tick > 170 && (a.from === 5 && a.to === 0 || a.from === 0 && a.to === 5))).toBe(true);
  expect(next.maxStrikeWait).toBeLessThan(3);
}, 30_000);

it.each(["A", "E", "elite"] as const)("B.5-3 measures real movement and strikes after local order recovery: %s", key => {
  const { impacts, ...result } = auditFront(b5Scenario(key, "recovery"));
  console.info("B5_RECOVERY", key, JSON.stringify({ ...result, hits: impacts.length }));
  expect(impacts.length).toBeGreaterThan(100);
  expect(result.walls + result.repeat).toBe(0);
  expect(result.maxStrikeWait).toBeLessThan(3);
}, 30_000);

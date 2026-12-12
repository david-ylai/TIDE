import { expect, it } from "vitest";
import { b4Scenario } from "../src/idlearmy/data/b4-scenarios";
import { auditFront } from "./fixtures/idlearmy-front-audit";

it.each(["A", "E", "reinforce", "elite"] as const)("B.5-1 records B.4 at 140%% through the late battle: %s", key => {
  const { impacts, ...result } = auditFront(b4Scenario(key, "play"));
  console.info("B5_BASELINE", key, JSON.stringify({ ...result, hits: impacts.length }));
  expect(impacts.length).toBeGreaterThan(100);
  expect(result.walls + result.repeat).toBe(0);
}, 30_000);

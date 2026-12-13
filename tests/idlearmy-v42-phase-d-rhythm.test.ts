import { expect, it } from "vitest";
import { observeRhythm, rhythmReport } from "./fixtures/idlearmy-phase-d";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";

it.each(["bridge:B1","c39:M1R:latest","bow:G1:latest"] as const)("D.1 baseline rhythm %s", preset => {
  const result = observeRhythm(sandboxScenario(preset));
  console.info("D1",preset,JSON.stringify(rhythmReport(result)));
  expect(result.summary.status).toBe("settled");
  expect(result.summary.tick).toBeLessThanOrEqual(2400);
  expect(result.firstHit).toBeGreaterThan(0);
  expect(result.terrainViolations).toBe(0);
  expect(result.participants.every(n=>n>0)).toBe(true);
});

import { expect, it } from "vitest";
import { BattleEngine } from "../src/expedition/battle/engine";
import { regimentBattle } from "./fixtures/regiment-battle";
import type { BattlePhase } from "../src/expedition/battle/observation";

it("optional phase boundaries preserve the fixed-step battle and actual events", () => {
  const setup = regimentBattle(
    [
      { kind: "infantry", count: 16 },
      { kind: "archer", count: 8 },
    ],
    [{ kind: "infantry", count: 24 }],
  );
  const plain = new BattleEngine(setup),
    measured = new BattleEngine(setup);
  const phases: BattlePhase[] = [];
  let completed = 0;
  const observer = {
    begin: (phase: BattlePhase) => phases.push(phase),
    end: () => {
      completed++;
    },
  };
  const canonical = (value: unknown) =>
    JSON.stringify(value, (key, v) =>
      key === "sessionId" || key === "eventId" ? undefined : v,
    );
  for (let tick = 0; tick < 160 && !plain.result; tick++) {
    plain.step();
    measured.step(false, observer);
    expect(canonical(measured.store.units)).toBe(canonical(plain.store.units));
    expect(canonical(measured.events.gameplay)).toBe(
      canonical(plain.events.gameplay),
    );
    expect(canonical(measured.combat.impacts)).toBe(
      canonical(plain.combat.impacts),
    );
    expect(measured.result).toEqual(plain.result);
  }
  expect(completed).toBe(measured.tick);
  expect(phases.slice(0, 8)).toEqual([
    "result",
    "spatial",
    "movement",
    "collision",
    "motion",
    "spatial",
    "combat",
    "result",
  ]);
  expect(phases).toHaveLength(completed * 8);
  expect(measured.tick).toBe(plain.tick);
  expect(measured.time).toBe(plain.time);
});

import { expect, it } from "vitest";
import { observeRhythm, rhythmReport } from "./fixtures/idlearmy-phase-d";
import { phaseDScenario } from "../src/idlearmy/data/phase-d-scenes";
import { bridgeScenario } from "../src/idlearmy/data/bridge-review";
import { runHeadless } from "../src/idlearmy/battle/headless";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";

async function replayHash(input: BattleScenario) {
  const moduleName = "node:crypto";
  type Hash = { update(data: string): Hash; digest(encoding: "hex"): string };
  const { createHash } = await import(moduleName) as { createHash(algorithm: "sha256"): Hash };
  const state = createHash("sha256"), facts = createHash("sha256");
  const result = runHeadless(input,{
    onTick: b => state.update(JSON.stringify([b.tick,b.store.units.map(u=>[
      u.id,u.hp,u.x,u.y,u.heading,u.target,u.attackAt,u.cooldown,u.chargeSpent,u.movementIntent,
    ])])),
    onEvent: event => {
      facts.update(JSON.stringify(Object.fromEntries(Object.entries(event).filter(([key])=>key!=="sessionId" && key!=="eventId"))));
    },
  });
  return {result,state:state.digest("hex"),events:facts.digest("hex")};
}

it.each(["small","DDM","DDL","DN"] as const)("D.4 full encounter, legal movement and tick replay: %s", async key => {
  const input = key==="small" ? bridgeScenario(1) : phaseDScenario(key);
  const result = observeRhythm(input);
  console.info("D4",key,JSON.stringify(rhythmReport(result)));
  const [minimum,maximum] = key==="small" ? [40,60] : key==="DDL" ? [250,400] : key==="DN" ? [80,100] : [100,150];
  expect(result.initial).toBeGreaterThanOrEqual(minimum);
  expect(result.initial).toBeLessThanOrEqual(maximum);
  expect(result.summary.status).toBe("settled");
  expect(result.summary.hz).toBe(20);
  expect(result.summary.tick).toBeLessThanOrEqual(2400);
  expect(result.terrainViolations).toBe(0);
  // Trace replay is separate from timing measurement, and covers every HP/position/target tick and all facts.
  const first = await replayHash(input), replay = await replayHash(result.inputReplay);
  expect(replay).toEqual(first);
  console.info("D4-REPLAY",key,first.state,first.events);
},20000);

it("retains the exact 120-second cap with honest settlement", () => {
  const scene = bridgeScenario(1);
  const session = runHeadless({...scene,armies:scene.armies.map(army=>({...army,
    holds:Object.fromEntries(army.progress.formations.map(f=>[f.id,120])),
  }))});
  expect(session.tick).toBe(2400);
  expect(session.seconds).toBe(120);
  expect(session.reason).toBe("timeLimit");
});

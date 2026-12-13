import { expect, it } from "vitest";
import { phaseDScenario, phaseDPreset, deployments } from "../src/idlearmy/data/phase-d-scenes";
import { observeRhythm } from "./fixtures/idlearmy-phase-d";

it.each(["DF","DO","DR"] as const)("D.3 natural tactical opportunity: %s", key => {
  const input = phaseDScenario(key), result = observeRhythm(input);
  const {finalState: _state,inputReplay: _input,...summary}=result;
  console.info("D3",key,JSON.stringify(summary));
  expect(result.summary.status).toBe("settled");
  expect(result.terrainViolations).toBe(0);
  expect(result.participants.every(n=>n>0)).toBe(true);
  expect(input.commands ?? []).toEqual([]);
  expect(phaseDPreset(`d:${key}:screen:latest`)).toEqual(phaseDPreset(`d:${key}:screen:baseline`));
});

it("D.3 compares four deployments with unchanged troops, terrain, seed, stats and opponent", () => {
  const base = phaseDScenario("DT","screen");
  for (const layout of Object.keys(deployments) as (keyof typeof deployments)[]) {
    const input = phaseDScenario("DT",layout);
    expect(input.armies[1]).toEqual(base.armies[1]);
    expect(input.armies[0].progress).toEqual(base.armies[0].progress);
    expect(input.scene).toEqual(base.scene);
    expect(input.configurationVersion).toBe(base.configurationVersion);
    expect(input.seed).toBe(base.seed);
    if (layout!=="screen") expect(input.armies[0].positions).not.toEqual(base.armies[0].positions);
    const result=observeRhythm(input);
    const {finalState: _state,inputReplay: _input,...summary}=result;
    console.info("D3-DEPLOYMENT",layout,JSON.stringify(summary));
    expect(result.summary.status).toBe("settled");
    expect(result.terrainViolations).toBe(0);
  }
});

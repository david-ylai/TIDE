import { describe, expect, it } from "vitest";
import { archivedArmsScenes, armsReview, armsReviewPreset, hasArmsComparison, initialManualReview, manualReview, meleeReview, meleeReviewPreset, reviewPreset } from "../src/idlearmy/data/manual-review";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";

describe("current manual review entry", () => {
  it("defaults to eight Phase D scenes and keeps earlier bridges in the debug registry", () => {
    expect(manualReview.scenes.map(scene => scene.id)).toEqual(["A", "E", "elite"]);
    expect(armsReview.scenes.map(scene => scene.id)).toEqual(["DM","DF","DO","DR","DT","DN","DDM","DDL"]);
    expect(archivedArmsScenes.map(scene => scene.id)).toEqual(["B1","B2","B4","M1R","K1F","K3F","M1F","K13F","K1M","K13","S13","KX","K3M","K5M",
      "G1","R4D","BA","R5","K1","KW","K2","K3","R4","R4B","M1","screen","cavalry","concentration"]);
    for (const preset of [undefined, "frontageB", "b5:officer:play", "b5:narrow:play", "b5:A:recovery", "b4:A:play", "unknown",
      "c2:R3:forward", "c2:R5:standard", "c3:K2:standard", "c3:K6:standard", "c39:K6R:latest", "bridge:B3"]) {
      expect(initialManualReview(preset)).toEqual({ mode: "arms", scene: armsReview.scenes[0], version: "latest" });
    }
    expect(sandboxScenario("c39:K6R:latest").commands?.[0].type).toBe("testBlockers");
    for (const id of ["B1", "B2", "B4"] as const) {
      const preset = armsReviewPreset(id, "latest");
      expect(sandboxScenario(preset).scene.terrain).toBe("bridge");
      expect(initialManualReview(preset).scene.id).toBe("DM");
      expect(hasArmsComparison(id)).toBe(false);
    }
  });

  it("changes only cavalry deployment when comparing centre and outside", () => {
    const inner = "c3:K4:standard", outer = "c3:K4:outer";
    const a = sandboxScenario(inner), b = sandboxScenario(outer);
    expect(a.rulesVersion).toBe("v4-engagement-cavalry-trial-1");
    expect(a.rulesVersion).toBe(b.rulesVersion);
    expect(a.armies.map(x => x.progress)).toEqual(b.armies.map(x => x.progress));
    expect(a.armies[1].positions).toEqual(b.armies[1].positions);
    expect(a.armies[0].positions).not.toEqual(b.armies[0].positions);
    expect(initialManualReview(outer).scene.id).toBe("DM");
  });

  it.each(archivedArmsScenes.filter(scene => !["B1","B2","B4"].includes(scene.id)))("$id compares rules or positions but never both", ({id})=>{
    const a = armsReviewPreset(id,"latest"), b = armsReviewPreset(id,"baseline");
    const latest = sandboxScenario(a), baseline = sandboxScenario(b);
    const current = new ScenarioBattle(latest), previous = new ScenarioBattle(baseline);
    expect(latest.scene).toEqual(baseline.scene);
    const deployment=id==="screen"||id==="cavalry"||id==="concentration";
    if(deployment) {
      expect(latest.armies[1]).toEqual(baseline.armies[1]);
      expect(latest.armies[0].progress).toEqual(baseline.armies[0].progress);
      expect(latest.armies[0].positions).not.toEqual(baseline.armies[0].positions);
    } else expect(latest.armies).toEqual(baseline.armies);
    expect(latest.seed).toBe(baseline.seed);
    expect(current.battle.store.units.map(u=>u.stats)).toEqual(previous.battle.store.units.map(u=>u.stats));
    expect(latest.rulesVersion===baseline.rulesVersion).toBe(deployment);
    expect(initialManualReview(b).scene.id).toBe("DM");
    current.dispose();previous.dispose();
  });

  it.each(manualReview.scenes)("$id starts both versions from the exact same configuration inputs", scene => {
    const resolve = (preset: ReturnType<typeof reviewPreset>) => {
      const { rulesVersion, configurationVersion, ...setup } = sandboxScenario(preset);
      return { rulesVersion, configurationVersion, setup };
    };
    const latestPreset = reviewPreset(scene.id, "latest");
    const baselinePreset = reviewPreset(scene.id, "baseline");
    const latest = resolve(latestPreset);
    const baseline = resolve(baselinePreset);
    expect(latest.rulesVersion).toBe("v4-engagement-local-rejoin-1");
    expect(baseline.rulesVersion).toBe("v4-engagement-continuous-frontage-1");
    expect(latest.setup).toEqual(baseline.setup);
    expect(initialManualReview(latestPreset)).toEqual({ mode: "rejoin", scene, version: "latest" });
    expect(initialManualReview(baselinePreset)).toEqual({ mode: "rejoin", scene, version: "baseline" });
    const a = new ScenarioBattle(sandboxScenario(baselinePreset));
    const b = new ScenarioBattle(sandboxScenario(latestPreset));
    expect(a.battle.hz).toBe(20);
    expect(b.battle.hz).toBe(a.battle.hz);
    expect(b.battle.configuration.limits.battleSeconds).toBe(120);
    expect(b.battle.configuration.attackCadenceTrial).toBe(true);
    expect(a.battle.configuration.attackCadenceTrial).toBe(true);
    expect(b.battle.store.units.length).toBe(a.battle.store.units.length);
    for (const [i, unit] of b.battle.store.units.entries()) {
      const original = a.battle.store.units[i].stats;
      expect(unit.stats).toEqual(original);
    }
    a.dispose(); b.dispose();
  });

  it.each(meleeReview.scenes)("$id keeps the same melee rules and changes only the deployment", scene => {
    const first = meleeReviewPreset(scene.id, "latest"), other = meleeReviewPreset(scene.id, "baseline");
    expect(initialManualReview(first)).toEqual({ mode: "melee", scene, version: "latest" });
    expect(initialManualReview(other)).toEqual({ mode: "melee", scene, version: "baseline" });
    const a = sandboxScenario(first), b = sandboxScenario(other);
    expect(a.rulesVersion).toBe("v4-engagement-melee-trial-1");
    expect(a.rulesVersion).toBe(b.rulesVersion);
    expect(a.armies.map(x => x.progress)).toEqual(b.armies.map(x => x.progress));
    expect(a.armies[0].positions).not.toEqual(b.armies[0].positions);
    expect(a.armies[1].positions).toEqual(b.armies[1].positions);
  });
});

import { describe, expect, it } from "vitest";
import { initialManualReview, manualReview, reviewPreset } from "../src/idlearmy/data/manual-review";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";

describe("current manual review entry", () => {
  it("defaults to the new A without allowing historical presets into the active list", () => {
    expect(manualReview.scenes.map(scene => scene.id)).toEqual(["A", "E", "reinforce", "elite"]);
    for (const preset of [undefined, "frontageB", "b5:officer:play", "b5:narrow:play", "b5:A:recovery", "b4:A:play", "unknown"]) {
      expect(initialManualReview(preset)).toEqual({ scene: manualReview.scenes[0], version: "latest" });
    }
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
    expect(latest.rulesVersion).toBe("v4-engagement-continuous-frontage-1");
    expect(baseline.rulesVersion).toBe("v4-engagement-shared-frontage-1");
    expect(latest.setup).toEqual(baseline.setup);
    expect(initialManualReview(latestPreset)).toEqual({ scene, version: "latest" });
    expect(initialManualReview(baselinePreset)).toEqual({ scene, version: "baseline" });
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
});

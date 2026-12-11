import { describe, expect, it } from "vitest";
import { initialManualReview, manualReview, reviewPreset } from "../src/idlearmy/data/manual-review";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";

describe("current manual review entry", () => {
  it("defaults to the new A without allowing historical presets into the active list", () => {
    expect(manualReview.scenes.map(scene => scene.id)).toEqual(["A", "E", "reinforce", "layout", "narrow"]);
    for (const preset of [undefined, "frontageB", "experimentAv3", "pressureAEqual", "twoRankAEqual", "seedProbe", "unknown"]) {
      expect(initialManualReview(preset)).toEqual({ scene: manualReview.scenes[0], version: "latest", fast: false, layout: "balanced" });
    }
  });

  it.each(manualReview.scenes)("$id starts both versions from the exact same configuration inputs", scene => {
    const resolve = (preset: ReturnType<typeof reviewPreset>) => {
      const { rulesVersion, configurationVersion, ...setup } = sandboxScenario(preset);
      return { rulesVersion, configurationVersion, setup };
    };
    const latestPreset = reviewPreset(scene.id, "latest", false);
    const baselinePreset = reviewPreset(scene.id, "baseline", false);
    const latest = resolve(latestPreset);
    const baseline = resolve(baselinePreset);
    expect(latest.rulesVersion).toBe("v4-engagement-regiment-tactics-1");
    expect(baseline.rulesVersion).toBe("v4-engagement-contact-wrap-1");
    expect(latest.setup).toEqual(baseline.setup);
    expect(resolve(reviewPreset(scene.id, "latest", true)).setup).toEqual(latest.setup);
    expect(resolve(reviewPreset(scene.id, "baseline", true)).setup).toEqual(baseline.setup);
    expect(initialManualReview(latestPreset)).toEqual({ scene, version: "latest", fast: false, layout: "balanced" });
    expect(initialManualReview(baselinePreset)).toEqual({ scene, version: "baseline", fast: false, layout: "balanced" });
  });
});

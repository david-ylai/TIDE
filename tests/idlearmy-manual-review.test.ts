import { describe, expect, it } from "vitest";
import { initialManualReview, manualReview } from "../src/idlearmy/data/manual-review";
import { sandboxScenario } from "../src/idlearmy/data/sandbox";

describe("current manual review entry", () => {
  it("defaults to the new A without allowing historical presets into the active list", () => {
    expect(manualReview.scenes.map(scene => scene.id)).toEqual(["A", "E", "E2"]);
    for (const preset of [undefined, "frontageB", "experimentAv3", "pressureAEqual", "twoRankAEqual", "seedProbe", "unknown"]) {
      expect(initialManualReview(preset)).toEqual({ scene: manualReview.scenes[0], version: "latest" });
    }
  });

  it.each(manualReview.scenes)("$id starts both versions from the exact same configuration inputs", scene => {
    const resolve = (preset: typeof scene.latest) => {
      const { rulesVersion, configurationVersion, ...setup } = sandboxScenario(preset);
      return { rulesVersion, configurationVersion, setup };
    };
    const latest = resolve(scene.latest);
    const baseline = resolve(scene.baseline);
    expect(latest.rulesVersion).toBe("v4-engagement-contact-wrap-1");
    expect(baseline.rulesVersion).toBe("v4-engagement-two-rank-1");
    expect(latest.setup).toEqual(baseline.setup);
    expect(initialManualReview(scene.latest)).toEqual({ scene, version: "latest" });
    expect(initialManualReview(scene.baseline)).toEqual({ scene, version: "baseline" });
  });
});

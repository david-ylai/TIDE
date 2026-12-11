import type { SandboxScenario } from "./sandbox";

export type ReviewVersion = "latest" | "baseline";

interface ReviewScene {
  readonly id: string;
  readonly label: string;
  readonly latest: SandboxScenario;
  readonly baseline: SandboxScenario;
}

interface ManualReview {
  readonly versions: Readonly<Record<ReviewVersion, string>>;
  readonly scenes: readonly [ReviewScene, ...ReviewScene[]];
}

// Replace only this allowlist when the active manual review changes.
export const manualReview: ManualReview = {
  versions: { latest: "Phase A.1（110%）", baseline: "Phase A 原版" },
  scenes: [
    { id: "A", label: "A｜單方陣對戰", latest: "pressureA", baseline: "experimentA" },
    { id: "B", label: "B｜寬敵軍戰線", latest: "pressureB", baseline: "experimentB" },
    { id: "D", label: "D｜自然傷亡與推進", latest: "pressureD", baseline: "experimentD" },
    { id: "C", label: "C｜前後雙方陣（僅觀察）", latest: "pressureC", baseline: "experimentC" },
  ],
};

export function initialManualReview(preset?: string): { scene: ReviewScene; version: ReviewVersion } {
  for (const scene of manualReview.scenes) {
    if (preset === scene.latest) return { scene, version: "latest" };
    if (preset === scene.baseline) return { scene, version: "baseline" };
  }
  return { scene: manualReview.scenes[0], version: "latest" };
}

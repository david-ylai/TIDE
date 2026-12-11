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
  versions: { latest: "Phase A.2（+5%）", baseline: "Phase A.1 原版" },
  scenes: [
    { id: "A", label: "A｜單方陣對戰", latest: "twoRankA", baseline: "pressureA" },
    { id: "B", label: "B｜寬敵軍戰線", latest: "twoRankB", baseline: "pressureB" },
    { id: "D", label: "D｜傷亡補位", latest: "twoRankD", baseline: "pressureD" },
    { id: "E", label: "E｜25 強兵對 75 弱兵", latest: "twoRankE", baseline: "twoRankEPressure" },
  ],
};

export function initialManualReview(preset?: string): { scene: ReviewScene; version: ReviewVersion } {
  for (const scene of manualReview.scenes) {
    if (preset === scene.latest) return { scene, version: "latest" };
    if (preset === scene.baseline) return { scene, version: "baseline" };
  }
  return { scene: manualReview.scenes[0], version: "latest" };
}

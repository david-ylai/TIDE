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
  versions: { latest: "Phase A.3 接敵展開", baseline: "Phase A.2 原版" },
  scenes: [
    { id: "A", label: "A｜單方陣對戰", latest: "contactWrapA", baseline: "twoRankA" },
    { id: "E", label: "E｜25 強兵對 75 弱兵", latest: "contactWrapE", baseline: "twoRankE" },
    { id: "E2", label: "E2｜25 對 75・寬部署", latest: "contactWrapE2", baseline: "twoRankE2" },
  ],
};

export function initialManualReview(preset?: string): { scene: ReviewScene; version: ReviewVersion } {
  for (const scene of manualReview.scenes) {
    if (preset === scene.latest) return { scene, version: "latest" };
    if (preset === scene.baseline) return { scene, version: "baseline" };
  }
  return { scene: manualReview.scenes[0], version: "latest" };
}

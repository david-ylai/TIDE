import { deployments, tacticLabels, type DeploymentComparison, type TacticCase, type TacticPreset } from "./tactical-scenarios";

export type ReviewVersion = "latest" | "baseline";

// The public menu is this allowlist, not the complete debug preset registry.
export const manualReview = {
  versions: { latest: "B.3 新版", baseline: "A.3 原版" },
  scenes: Object.entries(tacticLabels).map(([id, label]) => ({ id: id as TacticCase, label })),
  deployments,
};

export function reviewPreset(scene: TacticCase, version: ReviewVersion, fast: boolean,
  layout: DeploymentComparison = "balanced"): TacticPreset {
  return `tactic:${scene}:${scene === "layout" ? layout : "balanced"}:${version}:${fast ? "fast" : "normal"}`;
}

export function initialManualReview(preset?: string) {
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    for (const fast of [false, true]) for (const layout of Object.keys(deployments) as DeploymentComparison[]) {
      if (reviewPreset(scene.id, version, fast, layout) === preset)
        return { scene, version, fast, layout: scene.id === "layout" ? layout : "balanced" as const };
    }
  return { scene: manualReview.scenes[0], version: "latest" as const, fast: false, layout: "balanced" as const };
}

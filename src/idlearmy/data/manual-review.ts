import type { B5Preset, RejoinPreset } from "./b5-scenarios";
import { meleeReviewScenes, type MeleeCase, type MeleePreset } from "./c1-scenarios";

export type ReviewVersion = "latest" | "baseline";
export type ReviewMode = "rejoin" | "melee";

// The public menu is this allowlist, not the complete debug preset registry.
export const manualReview = {
  versions: { latest: "B.5.1 新版", baseline: "B.5 原版" },
  scenes: [
    { id: "A", label: "單方陣對戰" },
    { id: "E", label: "25 強兵對 75 弱兵" },
    { id: "elite", label: "精銳方陣連續突破" },
  ] as const,
};

export function reviewPreset(scene: (typeof manualReview.scenes)[number]["id"], version: ReviewVersion): B5Preset | RejoinPreset {
  return version === "latest" ? `b51:${scene}:play` : `b5:${scene}:play`;
}

export const meleeReview = {
  versions: { latest: "原部署", baseline: "對照部署" },
  scenes: meleeReviewScenes,
};
export function meleeReviewPreset(scene: MeleeCase, version: ReviewVersion): MeleePreset {
  return `c1:${scene}:${version === "latest" ? "standard" : "alternate"}`;
}

export function initialManualReview(preset?: string) {
  for (const scene of meleeReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (meleeReviewPreset(scene.id, version) === preset) return { mode: "melee" as const, scene, version };
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (reviewPreset(scene.id, version) === preset) return { mode: "rejoin" as const, scene, version };
  return { mode: "rejoin" as const, scene: manualReview.scenes[0], version: "latest" as const };
}

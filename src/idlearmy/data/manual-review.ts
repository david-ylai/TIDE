import type { B5Preset, RejoinPreset } from "./b5-scenarios";
import { meleeReviewScenes, type MeleeCase, type MeleePreset } from "./c1-scenarios";
import type { ArcherPreset } from "./c2-scenarios";
import type { CavalryPreset } from "./c3-scenarios";
import { terrainScenes, type TerrainCase, type TerrainPreset } from "./terrain-review-scenarios";

export type ReviewVersion = "latest" | "baseline";
export type ReviewMode = "rejoin" | "melee" | "arms";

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

export const armsReview = {
  versions: { latest: "修正版", baseline: "原版" },
  scenes: terrainScenes,
};
export function armsReviewPreset(scene: TerrainCase, version: ReviewVersion): ArcherPreset | CavalryPreset | TerrainPreset {
  if (version==="latest" || !hasArmsComparison(scene)) return `terrain:${scene}`;
  if (scene==="R1" || scene==="R2" || scene==="R4" || scene==="R4B") return `c23:${scene}:standard`;
  return scene==="R4D" || scene==="G1" ? `terrain:${scene}` : `c32:${scene}:standard`;
}
export const hasArmsComparison = (scene: string) => terrainScenes.some(s=>s.id===scene && s.comparison);

export function initialManualReview(preset?: string) {
  for (const scene of armsReview.scenes) {
    if (armsReviewPreset(scene.id, "latest") === preset) return { mode: "arms" as const, scene, version: "latest" as const };
    if (scene.comparison && armsReviewPreset(scene.id, "baseline") === preset)
      return { mode: "arms" as const, scene, version: "baseline" as const };
  }
  for (const scene of meleeReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (meleeReviewPreset(scene.id, version) === preset) return { mode: "melee" as const, scene, version };
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (reviewPreset(scene.id, version) === preset) return { mode: "rejoin" as const, scene, version };
  return { mode: "arms" as const, scene: armsReview.scenes[0], version: "latest" as const };
}

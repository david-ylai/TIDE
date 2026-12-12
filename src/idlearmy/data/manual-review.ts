import type { B5Preset, RejoinPreset } from "./b5-scenarios";
import { meleeReviewScenes, type MeleeCase, type MeleePreset } from "./c1-scenarios";
import { lineLabels, type ArcherPreset } from "./c2-scenarios";
import { cavalryLabels, type CavalryPreset } from "./c3-scenarios";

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

const rangedScenes = (["R1", "R2", "R4", "R4B"] as const).map(id => ({ id, label: lineLabels[id], group: "弓箭手" }));
const cavalryScenes = (["K1", "K3", "K5", "M1"] as const).map(id =>
  ({ id, label: cavalryLabels[id], group: id === "M1" ? "共存" : "騎兵" }));
export const armsReview = {
  versions: { latest: "修正版", baseline: "原版" },
  scenes: [...rangedScenes, ...cavalryScenes],
};
export function armsReviewPreset(scene: (typeof armsReview.scenes)[number]["id"], version: ReviewVersion): ArcherPreset | CavalryPreset {
  if (scene === "R4B") return "c23:R4B:standard";
  if (scene === "R1" || scene === "R2" || scene === "R4")
    return `${version==="latest"?"c23":"c2"}:${scene}:standard`;
  return `${version==="latest"?"c32":"c3"}:${scene}:standard`;
}

export function initialManualReview(preset?: string) {
  for (const scene of armsReview.scenes) {
    if (armsReviewPreset(scene.id, "latest") === preset) return { mode: "arms" as const, scene, version: "latest" as const };
    if (scene.id !== "R4B" && armsReviewPreset(scene.id, "baseline") === preset)
      return { mode: "arms" as const, scene, version: "baseline" as const };
  }
  for (const scene of meleeReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (meleeReviewPreset(scene.id, version) === preset) return { mode: "melee" as const, scene, version };
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (reviewPreset(scene.id, version) === preset) return { mode: "rejoin" as const, scene, version };
  return { mode: "arms" as const, scene: armsReview.scenes[0], version: "latest" as const };
}

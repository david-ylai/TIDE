import type { B5Preset, RejoinPreset } from "./b5-scenarios";

export type ReviewVersion = "latest" | "baseline";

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

export function initialManualReview(preset?: string) {
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (reviewPreset(scene.id, version) === preset) return { scene, version };
  return { scene: manualReview.scenes[0], version: "latest" as const };
}

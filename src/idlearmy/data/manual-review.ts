import type { B4Case, B4Preset } from "./b4-scenarios";

export type ReviewVersion = "latest" | "baseline";

// The public menu is this allowlist, not the complete debug preset registry.
export const manualReview = {
  versions: { latest: "B.4 新版", baseline: "B.3 原版" },
  scenes: [
    { id: "A", label: "單方陣對戰" },
    { id: "E", label: "25 強兵對 75 弱兵" },
    { id: "reinforce", label: "原始多方陣突破及支援" },
    { id: "elite", label: "精銳方陣連續突破" },
    { id: "officer", label: "士官死亡測試" },
  ] as const,
};

export function reviewPreset(scene: B4Case, version: ReviewVersion): B4Preset {
  return `b4:${scene}:${version === "latest" ? "play" : "b3"}`;
}

export function initialManualReview(preset?: string) {
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (reviewPreset(scene.id, version) === preset) return { scene, version };
  return { scene: manualReview.scenes[0], version: "latest" as const };
}

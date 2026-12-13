import type { B5Preset, RejoinPreset } from "./b5-scenarios";
import { meleeReviewScenes, type MeleeCase, type MeleePreset } from "./c1-scenarios";
import { currentReviewScenes, type CurrentReviewKey, type TacticsPreset } from "./tactics-review";
import { bowReviewScenes,type BowReviewKey,type BowPreset } from "./bow-review-scenarios";
import { bridgeReviewScenes, type BridgePreset, type BridgeReviewKey } from "./bridge-review";
import { isPhaseD, type PhaseDPreset, type PhaseDKey } from "./phase-d-scenes";
import { isUnitReview, type UnitPreset, type UnitReviewKey } from "./v43-review";
import { tacticalReviewScenes, isTacticalReview, type TacticalPreset, type TacticalReviewKey } from "./v43-tactics-review";
import type { B1Preset } from "./v43-b1-review";
import { footprintReviewScenes, mountedReviewScenes, routingReviewScenes,
  type FootprintReviewKey, type MountedReviewKey, type MountedPreset, type RoutingReviewKey } from "./mounted-review";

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

export const archivedArmsScenes = [...bridgeReviewScenes.map(scene=>({...scene,group:"C.3.10 正式橋寬"})),
    ...routingReviewScenes.filter(scene=>scene.id!=="K6R").map(scene=>({...scene,group:"C.3.9 騎兵路線"})),
    ...footprintReviewScenes.filter(scene=>scene.id!=="K6F").map(scene=>({...scene,group:"C.3.8 友軍碰撞"})),
    ...mountedReviewScenes.map(scene=>({...scene,group:"C.3.7 騎兵續戰"})),
    ...bowReviewScenes.map(scene=>({...scene,group:"弓兵修正"})),
    ...currentReviewScenes.filter(scene=>scene.id!=="G1")];
export const armsReview = {
  versions: { latest: "V4.3 B.1 修正", baseline: "2612140142 B 原版" },
  scenes: tacticalReviewScenes,
};
export function isBowReview(scene:string):scene is BowReviewKey {
  return bowReviewScenes.some(s=>s.id===scene);
}
export function isMountedReview(scene: string): scene is MountedReviewKey {
  return mountedReviewScenes.some(s=>s.id===scene);
}
export function isFootprintReview(scene: string): scene is FootprintReviewKey {
  return footprintReviewScenes.some(s=>s.id===scene);
}
export function isRoutingReview(scene: string): scene is RoutingReviewKey {
  return routingReviewScenes.some(s=>s.id===scene);
}
function isBridgeReview(scene: string): scene is BridgeReviewKey {
  return bridgeReviewScenes.some(s=>s.id===scene);
}
export function armsReviewPreset(scene: CurrentReviewKey|BowReviewKey|MountedReviewKey|FootprintReviewKey|RoutingReviewKey|BridgeReviewKey|PhaseDKey|UnitReviewKey|TacticalReviewKey,
  version: ReviewVersion): TacticsPreset|BowPreset|MountedPreset|BridgePreset|PhaseDPreset|UnitPreset|TacticalPreset|B1Preset {
  if(isTacticalReview(scene))return `tactics-b1:${scene}:${version}`;
  if(isUnitReview(scene))return `units:${scene}:${version}`;
  if(isPhaseD(scene))return `d:${scene}:screen:${version}`;
  if(isBridgeReview(scene))return `bridge:${scene}`;
  if(isRoutingReview(scene))return `c39:${scene}:${version}`;
  if(isFootprintReview(scene))return `c38:${scene}:${version}`;
  if(isMountedReview(scene))return `c37:${scene}:${version}`;
  if(isBowReview(scene))return `bow:${scene}:${version}`;
  return `c4:${scene}:${version}`;
}
export const hasArmsComparison = (scene: string) => !isBridgeReview(scene) && (armsReview.scenes.some(s=>s.id===scene)||isUnitReview(scene));

export function initialManualReview(preset?: string) {
  for (const scene of armsReview.scenes) {
    if (armsReviewPreset(scene.id, "latest") === preset) return { mode: "arms" as const, scene, version: "latest" as const };
    if (armsReviewPreset(scene.id, "baseline") === preset)
      return { mode: "arms" as const, scene, version: "baseline" as const };
  }
  for (const scene of meleeReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (meleeReviewPreset(scene.id, version) === preset) return { mode: "melee" as const, scene, version };
  for (const scene of manualReview.scenes) for (const version of ["latest", "baseline"] as const)
    if (reviewPreset(scene.id, version) === preset) return { mode: "rejoin" as const, scene, version };
  return { mode: "arms" as const, scene: armsReview.scenes[0], version: "latest" as const };
}

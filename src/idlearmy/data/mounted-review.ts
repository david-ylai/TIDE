import { bowAscentTrial, mountedEnvelopeTrial } from "../battle/runtime";
import { cavalryScenario, mountedEnvelopeScenario } from "./c3-scenarios";
import { withBattleRules } from "./support-scenarios";

export const mountedReviewScenes = [
  { id: "K1M", label: "騎兵對劍士：衝後近戰" },
  { id: "K13", label: "騎兵一對三：錐形衝撞" },
  { id: "S13", label: "劍士一對三：包圍對照" },
  { id: "KX", label: "騎兵橫向衝撞" },
  { id: "K3M", label: "騎兵側翼攻擊弓兵" },
  { id: "K5M", label: "騎兵對長槍兵" },
] as const;
export type MountedReviewKey = typeof mountedReviewScenes[number]["id"];
export type MountedPreset = `c37:${MountedReviewKey}:${"latest"|"baseline"}`;
export const mountedPresets = Object.fromEntries(mountedReviewScenes.flatMap(({id,label}) =>
  (["latest","baseline"] as const).map(version => [`c37:${id}:${version}`, `C.3.7｜${label}・${version==="latest"?"新版":"6e2addd"}`])
)) as Record<MountedPreset,string>;

export function mountedReviewPreset(preset: MountedPreset) {
  const [,key,version]=preset.split(":");
  const scene = key==="K13" ? mountedEnvelopeScenario("local") : key==="S13" ? mountedEnvelopeScenario("foot") :
    key==="KX" ? mountedEnvelopeScenario("open") : cavalryScenario(key==="K3M"?"K3":key==="K5M"?"K5":"K1");
  return withBattleRules(scene, version==="latest" ? mountedEnvelopeTrial : bowAscentTrial);
}

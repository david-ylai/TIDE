import { bowAscentTrial, mountedEnvelopeTrial, mountedFootprintTrial } from "../battle/runtime";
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
export const footprintReviewScenes = [
  { id: "K1F", label: "騎兵對劍士：友軍碰撞" },
  { id: "K3F", label: "騎兵側翼攻弓：衝後補位" },
  { id: "M1F", label: "五兵種混戰：騎兵續戰" },
  { id: "K13F", label: "騎兵一對三：包圍與補位" },
  { id: "K6F", label: "騎兵窄橋通行" },
] as const;
export type FootprintReviewKey = typeof footprintReviewScenes[number]["id"];
export type MountedPreset = `c37:${MountedReviewKey}:${"latest"|"baseline"}` |
  `c38:${FootprintReviewKey}:${"latest"|"baseline"}`;
export const mountedPresets = Object.fromEntries(([
  [mountedReviewScenes,"c37","C.3.7","6e2addd"],
  [footprintReviewScenes,"c38","C.3.8","2612131053"],
] as const).flatMap(([scenes,prefix,phase,baseline]) =>
  scenes.flatMap(({id,label}) =>
    (["latest","baseline"] as const).map(version => [`${prefix}:${id}:${version}`, `${phase}｜${label}・${version==="latest"?"新版":baseline}`])
  )
)) as Record<MountedPreset,string>;

export function mountedReviewPreset(preset: MountedPreset) {
  const [phase,key,version]=preset.split(":");
  if (phase==="c38") {
    const scene=key==="K13F"?mountedEnvelopeScenario("local"):
      cavalryScenario(key==="K3F"?"K3":key==="M1F"?"M1":key==="K6F"?"K6":"K1");
    return withBattleRules(scene, version==="latest" ? mountedFootprintTrial : mountedEnvelopeTrial);
  }
  const scene = key==="K13" ? mountedEnvelopeScenario("local") : key==="S13" ? mountedEnvelopeScenario("foot") :
    key==="KX" ? mountedEnvelopeScenario("open") : cavalryScenario(key==="K3M"?"K3":key==="K5M"?"K5":"K1");
  return withBattleRules(scene, version==="latest" ? mountedEnvelopeTrial : bowAscentTrial);
}

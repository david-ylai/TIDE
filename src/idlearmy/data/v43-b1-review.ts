import { tacticalReviewScenario, tacticalReviewScenes, type TacticalReviewKey } from "./v43-tactics-review";
import { v43B1Trial } from "./v43-tactics";
import { withBattleRules } from "./support-scenarios";

export type B1Preset=`tactics-b1:${TacticalReviewKey}:${"latest"|"baseline"}`;
export const b1Presets=Object.fromEntries(tacticalReviewScenes.flatMap(({id,label})=>
  (["latest","baseline"] as const).map(version=>[`tactics-b1:${id}:${version}`,`${label}｜B.1 ${version}`]))) as Record<B1Preset,string>;
export function b1ReviewScenario(key:TacticalReviewKey,latest=true) {
  const old=tacticalReviewScenario(key);
  return latest?withBattleRules(old,v43B1Trial):old;
}
export function b1Preset(preset:B1Preset){const [,key,version]=preset.split(":");return b1ReviewScenario(key as TacticalReviewKey,version==="latest")}

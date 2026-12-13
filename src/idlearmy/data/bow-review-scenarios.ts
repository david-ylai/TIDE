import { bowAscentTrial,tacticsTrial } from "../battle/runtime";
import type { BattleScenario } from "../battle/scenario";
import { lineScenario } from "./c2-scenarios";
import { prototypeArmy } from "./c1-scenarios";
import { terrainPreset } from "./terrain-review-scenarios";
import { withBattleRules } from "./support-scenarios";

export const bowReviewScenes=[
  {id:"G1",label:"特殊入口固守"},
  {id:"R4D",label:"高低地弓兵互射"},
  {id:"BA",label:"沿坡道重新接戰"},
  {id:"R5",label:"弓兵重新接敵"},
] as const;
export type BowReviewKey=typeof bowReviewScenes[number]["id"];
export type BowPreset=`bow:${BowReviewKey}:${"latest"|"baseline"}`;
export const bowPresets=Object.fromEntries(bowReviewScenes.flatMap(({id,label})=>
  (["latest","baseline"] as const).map(version=>[`bow:${id}:${version}`, `C.4.1.1｜${label}・${version==="latest"?"修正版":"0b03185"}`])
)) as Record<BowPreset,string>;

export function ascentBowScenario(): BattleScenario {
  const arena=lineScenario("R4B");
  // The target stands deep on the plateau, beyond unboosted ground range
  // from its only entrance. Use normal units, speeds and projectile rules.
  const defenders=prototypeArmy("red",[["infantry",10,850,350]]);
  return {...arena,armies:[prototypeArmy("blue",[["archer",15,850,663]]),
    {...defenders,holds:{"line-0":57}}]};
}

export function bowReviewPreset(preset:BowPreset) {
  const [,key,version]=preset.split(":");
  const scene=key==="BA"?ascentBowScenario():key==="R5"?lineScenario("R5"):terrainPreset(key==="G1"?"terrain:G1":"terrain:R4D");
  return withBattleRules(scene,version==="latest"?bowAscentTrial:tacticsTrial);
}

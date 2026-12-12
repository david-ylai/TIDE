import { impactLineTrial,tacticsTrial,wedgeTrial } from "../battle/runtime";
import { wideCavalryScenario,cavalryScenario,cavalryLabels } from "./c3-scenarios";
import { terrainPreset } from "./terrain-review-scenarios";
import { tacticsComparisons,tacticsScenario,type TacticsCase } from "./tactical-review-scenarios";
import { withBattleRules } from "./support-scenarios";

export const currentReviewScenes=[
  {id:"K1",label:cavalryLabels.K1,group:"騎兵"},
  {id:"KW",label:"寬戰線衝撞",group:"騎兵"},
  {id:"K2",label:cavalryLabels.K2,group:"騎兵"},
  {id:"K3",label:cavalryLabels.K3,group:"騎兵"},
  {id:"R4",label:"高地 A：後方坡道",group:"高地"},
  {id:"R4B",label:"高地 B：正面斜坡",group:"高地"},
  {id:"G1",label:"特殊入口固守",group:"高地"},
  {id:"M1",label:cavalryLabels.M1,group:"部署對照"},
  ...(Object.keys(tacticsComparisons) as TacticsCase[]).map(id=>({id,label:tacticsComparisons[id].title,group:"部署對照"})),
] as const;
export type CurrentReviewKey=typeof currentReviewScenes[number]["id"];
export type TacticsPreset=`c4:${CurrentReviewKey}:${"latest"|"baseline"}`;
export const tacticsPresets=Object.fromEntries(currentReviewScenes.flatMap(({id,label})=>
  (["latest","baseline"] as const).map(version=>[`c4:${id}:${version}`, `C.4｜${label}・${version==="latest"?"試驗":"對照"}`]))) as Record<TacticsPreset,string>;

function deploymentKey(key:string):key is TacticsCase {
  return Object.hasOwn(tacticsComparisons,key);
}

export function reviewLabels(key:string) {
  return deploymentKey(key)?tacticsComparisons[key].labels:["試驗版","74ef9cc 對照"];
}
export function tacticReviewPreset(preset:TacticsPreset) {
  const [,key,version]=preset.split(":");
  if(deploymentKey(key))return tacticsScenario(key,version==="baseline");
  if(key==="KW"||key==="K2")return withBattleRules(key==="KW"?wideCavalryScenario():cavalryScenario("K2"),
    version==="latest"?impactLineTrial:wedgeTrial);
  const scene=terrainPreset(`terrain:${key as "R4"|"R4B"|"G1"|"M1"|"K1"|"K3"}`);
  return version==="latest"?withBattleRules(scene,tacticsTrial):scene;
}

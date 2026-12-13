import type { BattleScenario } from "../battle/scenario";
import { unitReviewScenario } from "./v43-review";
import { prototypeArmy } from "./c1-scenarios";
import { supportScenario, withBattleRules } from "./support-scenarios";
import { tacticsScenario } from "./tactical-review-scenarios";
import { v43TacticsTrial } from "./v43-tactics";
import { v43UnitTrial } from "./v43-configurations";

export const tacticalReviewScenes=[
  {id:"T1",label:"五兵種｜職責與協同",group:"V4.3 Phase B"},
  {id:"T2",label:"多方陣｜戰區分派",group:"V4.3 Phase B"},
  {id:"T3",label:"盾槍｜自動前後支援",group:"V4.3 Phase B"},
  {id:"T4",label:"正面後排側翼｜同步作戰",group:"V4.3 Phase B"},
  {id:"T5",label:"局部突破｜鄰線支援",group:"V4.3 Phase B"},
] as const;
export type TacticalReviewKey=typeof tacticalReviewScenes[number]["id"];
export const isTacticalReview=(id:string):id is TacticalReviewKey=>tacticalReviewScenes.some(s=>s.id===id);
export type TacticalPreset=`tactics:${TacticalReviewKey}:${"latest"|"baseline"}`;
export const tacticalPresets=Object.fromEntries(tacticalReviewScenes.flatMap(({id,label})=>
  (["latest","baseline"] as const).map(version=>[`tactics:${id}:${version}`,`${label}｜${version}`]))) as Record<TacticalPreset,string>;

export function tacticalReviewScenario(key:TacticalReviewKey,latest=true):BattleScenario {
  const original=key==="T1"?unitReviewScenario("U8"):key==="T3"?unitReviewScenario("U2"):
    key==="T4"?tacticsScenario("screen"):supportScenario("breakthrough");
  const scene=key==="T2"?{...original,armies:[prototypeArmy("blue",[
    ["swordsman",20,480,635],["swordsman",20,480,720],["swordsman",20,480,805]]),
    prototypeArmy("red",[["swordsman",20,410,420],["swordsman",20,550,420]])] as const}:original;
  return withBattleRules({...scene,armies:scene.armies.map(a=>({...a,progress:{...a.progress,
    formations:a.progress.formations.map(f=>({...f,kind:f.kind==="infantry"?"swordsman" as const:f.kind})),
  }})) as unknown as BattleScenario["armies"]},latest?v43TacticsTrial:v43UnitTrial);
}
export function tacticalPreset(preset:TacticalPreset){const [,key,version]=preset.split(":");return tacticalReviewScenario(key as TacticalReviewKey,version==="latest")}

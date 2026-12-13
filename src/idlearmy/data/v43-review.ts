import { v43UnitTrial, v43BowTrial, v43BridgeConfigurations } from "./v43-configurations";
import { mountedRoutingTrial, bowAscentTrial } from "../battle/runtime";
import type { BattleScenario } from "../battle/scenario";
import { meleeScenario } from "./c1-scenarios";
import { bowReviewPreset } from "./bow-review-scenarios";
import { cavalryScenario, mountedEnvelopeScenario } from "./c3-scenarios";
import { bridgeScenario } from "./bridge-review";
import { formationBridgeConfigurations } from "./formation-bridges";
import { withBattleRules } from "./support-scenarios";

export const unitReviewScenes = [
  {id:"U1",label:"劍士與盾兵｜方向防禦",group:"V4.3 Phase A"},
  {id:"U2",label:"盾槍防線｜跨陣支援",group:"V4.3 Phase A"},
  {id:"U3",label:"特殊入口｜弓兵重新接戰",group:"V4.3 Phase A"},
  {id:"U4",label:"低地弓兵｜合法登坡",group:"V4.3 Phase A"},
  {id:"U5",label:"騎兵一對三｜衝後近戰",group:"V4.3 Phase A"},
  {id:"U6",label:"長槍拒馬｜騎兵正面",group:"V4.3 Phase A"},
  {id:"U7",label:"正式一陣寬橋｜騎兵通行",group:"V4.3 Phase A"},
  {id:"U8",label:"五兵種｜屬性與協同",group:"V4.3 Phase A"},
] as const;
export type UnitReviewKey = typeof unitReviewScenes[number]["id"];
export const isUnitReview = (key:string):key is UnitReviewKey=>unitReviewScenes.some(scene=>scene.id===key);
export type UnitPreset = `units:${UnitReviewKey}:${"latest"|"baseline"}`;
export const unitPresets = Object.fromEntries(unitReviewScenes.flatMap(({id,label})=>
  (["latest","baseline"] as const).map(version=>[`units:${id}:${version}`,`${label}｜${version}`])
)) as Record<UnitPreset,string>;

export function unitReviewScenario(key:UnitReviewKey, latest=true):BattleScenario {
  const original = key==="U1" ? meleeScenario("C1") : key==="U2" ? meleeScenario("C3") :
    key==="U3" ? bowReviewPreset("bow:G1:latest") : key==="U4" ? bowReviewPreset("bow:BA:latest") :
    key==="U5" ? mountedEnvelopeScenario("local") : key==="U6" ? cavalryScenario("K5") :
    key==="U7" ? bridgeScenario(1) : cavalryScenario("M1");
  const configuration = key==="U3" || key==="U4" ? latest?v43BowTrial:bowAscentTrial :
    key==="U7" ? latest?v43BridgeConfigurations[0]:formationBridgeConfigurations[0] :
    latest?v43UnitTrial:mountedRoutingTrial;
  const scene=withBattleRules(original,configuration);
  if(!latest)return scene;
  return {...scene,armies:scene.armies.map(army=>({...army,progress:{...army.progress,
    formations:army.progress.formations.map(f=>({...f,kind:f.kind==="infantry"?"swordsman":f.kind})),
  }})) as unknown as BattleScenario["armies"]};
}
export function unitPreset(preset:UnitPreset) {
  const [,id,version]=preset.split(":");
  return unitReviewScenario(id as UnitReviewKey,version==="latest");
}

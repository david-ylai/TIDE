import type { BattleScenario } from "../battle/scenario";
import { mountedRoutingTrial } from "../battle/runtime";
import { cavalryScenario } from "./c3-scenarios";
import { prototypeArmy, type PrototypePlacement } from "./c1-scenarios";
import { contactWrapScenario } from "./contact-wrap-scenarios";
import { bridgeScenario } from "./bridge-review";
import { mountedRoutingShowcase } from "./sandbox-configurations";
import { tacticsScenario } from "./tactical-review-scenarios";
import { withBattleRules } from "./support-scenarios";

export const phaseDScenes = [
  {id:"DM",label:"五兵種混戰",group:"Phase D"},
  {id:"DF",label:"以少勝多",group:"Phase D"},
  {id:"DO",label:"優勢軍團碾壓",group:"Phase D"},
  {id:"DR",label:"側翼突破與逆轉觀察",group:"Phase D"},
  {id:"DT",label:"相同兵力不同布陣",group:"Phase D"},
  {id:"DN",label:"狹窄地形盾槍固守",group:"Phase D"},
  {id:"DDM",label:"中型軍團戰鬥",group:"Phase D"},
  {id:"DDL",label:"大型軍團戰鬥",group:"Phase D"},
] as const;
export type PhaseDKey = typeof phaseDScenes[number]["id"];
export const deployments = {screen:"盾槍防線",front:"正面強攻",concentration:"集中突破",flank:"側翼配置"} as const;
export type DeploymentKey = keyof typeof deployments;
export const isPhaseD = (key: string): key is PhaseDKey => phaseDScenes.some(scene=>scene.id===key);
export type PhaseDPreset = `d:${PhaseDKey}:${DeploymentKey}:${"latest"|"baseline"}`;
export const phaseDPresets = Object.fromEntries(phaseDScenes.flatMap(({id,label}) =>
  (Object.keys(deployments) as DeploymentKey[]).flatMap(layout =>
    (["latest","baseline"] as const).map(version=>[`d:${id}:${layout}:${version}`,`${label}｜${deployments[layout]}｜${version}`])
  ))) as Record<PhaseDPreset,string>;

export function phaseDScenario(key: PhaseDKey, layout: DeploymentKey = "screen"): BattleScenario {
  if (key === "DF") return withBattleRules(contactWrapScenario("E"),mountedRoutingShowcase);
  if (key === "DM") return withBattleRules(cavalryScenario("M1"),mountedRoutingTrial);
  if (key === "DN") {
    const scene = bridgeScenario(1);
    const red = prototypeArmy("red",[["shield",20,480,474],["spearman",20,480,405]]);
    return {...scene,armies:[prototypeArmy("blue",[["infantry",25,480,722],["spearman",20,480,795]]),
      {...red,holds:{"line-0":58,"line-1":58}}]};
  }
  if (key === "DT" || key === "DR") {
    const base = tacticsScenario("screen");
    const blue = base.armies[0], positions = Object.fromEntries(Object.entries(blue.positions).map(([id,p])=>[id,{...p}]));
    const deployment = key === "DR" ? "flank" : layout;
    if (deployment === "screen" || deployment === "front") {
      positions["line-4"]={x:415,y:800}; positions["line-5"]={x:548,y:800};
    }
    if (deployment === "front") [positions["line-0"],positions["line-2"]]=[positions["line-2"],positions["line-0"]];
    if (deployment === "concentration") for (const p of Object.values(positions)) p.x -= 105;
    return withBattleRules({...base,armies:[{...blue,positions},base.armies[1]]},mountedRoutingTrial);
  }
  const blue: PrototypePlacement[] = key === "DO" ?
    [["infantry",25,365,690],["shield",25,480,690],["spearman",25,595,690]] :
    (["infantry","shield","spearman","archer","cavalry","infantry"] as const).map((kind,i)=>[
      kind,key==="DDL"?25:10,180+i*120,kind==="archer"?780:690,
    ]);
  const red: PrototypePlacement[] = key === "DO" ? [["infantry",10,420,420],["shield",10,550,420]] :
    blue.map(([kind,count,x,y])=>[kind,count,x,1120-y]);
  return withBattleRules({schemaVersion:1,seed:0,configurationVersion:"",rulesVersion:"",
    scene:{terrain:"plains"},armies:[prototypeArmy("blue",blue),prototypeArmy("red",red)]},mountedRoutingTrial);
}
export function phaseDPreset(preset: PhaseDPreset) {
  const [,key,layout]=preset.split(":");
  return phaseDScenario(key as PhaseDKey,layout as DeploymentKey);
}

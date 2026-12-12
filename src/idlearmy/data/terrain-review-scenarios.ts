import { terrainMarchTrial,wedgeTrial } from "../battle/runtime";
import { prototypeArmy } from "./c1-scenarios";
import { lineLabels,lineScenario } from "./c2-scenarios";
import { cavalryLabels,cavalryScenario } from "./c3-scenarios";
import { entranceScenario } from "./entrance-scenario";
import { withBattleRules } from "./support-scenarios";

const hills=["R1","R2","R4","R4B","R4D"] as const;
const riders=["K1","K3","K5","M1"] as const;
export const terrainScenes=[
  ...hills.map(id=>({id,label:id==="R4D"?"高低地弓兵互射":lineLabels[id].replace("（新增）",""),group:"弓箭手與高地",comparison:id!=="R4D"})),
  ...riders.map(id=>({id,label:cavalryLabels[id],group:id==="M1"?"共存":"騎兵",comparison:true})),
  {id:"G1" as const,label:"特殊入口固守",group:"特殊入口",comparison:false},
];
export type TerrainCase=(typeof terrainScenes)[number]["id"];
export type TerrainPreset=`terrain:${TerrainCase}`;
export const terrainPresets=Object.fromEntries(terrainScenes.map(s=>[`terrain:${s.id}`,s.label])) as Record<TerrainPreset,string>;

export function terrainPreset(preset: TerrainPreset) {
  const key=preset.split(":")[1] as TerrainCase;
  if(key==="G1") return entranceScenario();
  if(key==="R4D") {
    const scene=lineScenario("R4B");
    return withBattleRules({...scene,armies:[scene.armies[0],prototypeArmy("red",[["archer",20,845,790]])]},terrainMarchTrial);
  }
  return key.startsWith("R") ? withBattleRules(lineScenario(key as Exclude<typeof hills[number],"R4D">),terrainMarchTrial) :
    withBattleRules(cavalryScenario(key as typeof riders[number]),wedgeTrial);
}

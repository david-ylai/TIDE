import { tacticsTrial } from "../battle/runtime";
import type { BattleScenario } from "../battle/scenario";
import { prototypeArmy,type PrototypePlacement } from "./c1-scenarios";
import { withBattleRules } from "./support-scenarios";

export const tacticsComparisons={
  screen:{title:"盾槍掩護",labels:["盾兵在前","弓兵在前"]},
  cavalry:{title:"騎兵機動",labels:["騎兵居中","騎兵在外"]},
  concentration:{title:"方陣戰線",labels:["集中一側","平均分布"]},
} as const;
export type TacticsCase=keyof typeof tacticsComparisons;
const base:readonly PrototypePlacement[]=[
  ["shield",10,480,624],["spearman",10,480,666],["archer",10,480,732],
  ["infantry",10,382,623],["cavalry",10,270,720],["cavalry",10,710,720],
];
const opposing:readonly PrototypePlacement[]=[
  ["shield",10,480,461],["spearman",10,480,416],["archer",10,480,354],
  ["infantry",10,575,462],["cavalry",10,729,356],["cavalry",10,253,356],
];
export function tacticsScenario(key:TacticsCase,other=false):BattleScenario {
  const blue=prototypeArmy("blue",base);
  const points=Object.fromEntries(Object.entries(blue.positions).map(([id,p])=>[id,{...p}]));
  if(key==="screen" && other) [points["line-0"],points["line-2"]]=[points["line-2"],points["line-0"]];
  if(key==="cavalry" && !other) {
    points["line-4"]={x:415,y:785};
    points["line-5"]={x:548,y:785};
  }
  if(key==="concentration"&&!other) for(const p of Object.values(points)) p.x-=105;
  return withBattleRules({schemaVersion:1,seed:0,configurationVersion:"",rulesVersion:"",
    scene:{terrain:"plains"},armies:[{...blue,positions:points},prototypeArmy("red",opposing)]},tacticsTrial);
}

import { terrainMarchTrial } from "../battle/runtime";
import { lineScenario } from "./c2-scenarios";
import { prototypeArmy } from "./c1-scenarios";
import { withBattleRules } from "./support-scenarios";

export function entranceScenario() {
  const scene=lineScenario("R4B");
  const defenders=prototypeArmy("red",[
    ["shield",10,850,506], ["spearman",10,850,467], ["archer",10,855,392], ["infantry",10,1138,563],
  ]);
  return withBattleRules({...scene,armies:[
    prototypeArmy("blue",[["infantry",25,850,610], ["archer",15,842,758], ["cavalry",10,1135,785]]),
    {...defenders,holds:{"line-0":49}},
  ]},terrainMarchTrial);
}

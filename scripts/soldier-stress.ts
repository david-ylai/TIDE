import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { prototypeArmy,type PrototypePlacement } from "../src/idlearmy/data/c1-scenarios";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step0811ETrial,step0811CTrial,step0810HTrial } from "../src/idlearmy/data/v43-tactics";

export function stressBattle(n:number,configuration=process.env.FRONT_SCHEDULE ? step0811ETrial :
  process.env.MOUNTED_RECOVERY ? step0811CTrial : step0810HTrial, reverse=false){
  const side=(blue:boolean)=>{
    const slots:PrototypePlacement[]=[];
    for(let i=0;i<n/25;i++){
      const y=Math.floor(i/8)*86;
      slots.push([(["shield","swordsman","spearman","archer","cavalry"] as const)[i%5],24,
        60+i%8*120,blue?640+y:465-y]);
    }
    return prototypeArmy(blue?"blue":"red",reverse?slots.reverse():slots);
  };
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration,
    armies:[side(true),side(false)],seed:43});
  assert.equal(b.store.units.length,2*n);
  const units=b.store.units;
  for(const [i,u] of units.entries()){
    assert(b.terrain.isFree(u,u.stats.radius),"outside field");
    for(let j=0;j<i;j++){
      const v=units[j];
      assert(Math.hypot(u.x-v.x,u.y-v.y)>=u.stats.radius+v.stats.radius-1e-6,"deployment overlap "+u.squad+"/"+v.squad);
    }
  }
  return b;
}

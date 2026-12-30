import { strict as assert } from "node:assert";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { automatic,field } from "../src/idlearmy/trial/field";
import { defaults,deploy } from "../src/idlearmy/trial/plain";
import { stages } from "../src/idlearmy/trial/campaign";
import { trial } from "../src/idlearmy/trial/settings";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { b1ReviewScenario } from "../src/idlearmy/data/v43-b1-review";
import { cavalryScenario,type CavalryCase } from "../src/idlearmy/data/c3-scenarios";
import { unitReviewScenario } from "../src/idlearmy/data/v43-review";
import { scenarioSetup, type BattleScenario } from "../src/idlearmy/battle/scenario";
import { prototypeWorld } from "../src/idlearmy/data/prototype-terrain";
import type { step0811CoordTrial } from "../src/idlearmy/data/v43-tactics";

export const fixedDeployments = ["K4","T4","G6","K3","K4out","K4m","K3m","T4m","K1","K2","K5","K6",
  "T1","T2","T3","T5","U3","U4","U7","K4:17","T4:17","G1","G2","G3","G4","G5","G7","G8","G9","G10","E1","E1m"];

export function fixedBattle(key:string, seed:number, configuration:typeof step0811CoordTrial, reverseBlue = false) {
  if (!key.startsWith("G")) {
    const k=key.slice(0,2);
    if (k==="U3"||k==="U4"||k==="U7"){
      const original=scenarioSetup(unitReviewScenario(k));
      assert(original.configuration);
      const {rules}=original.configuration;
      return new ArmyBattle({...original,seed,configuration:{...original.configuration,
        version:configuration.version+"-"+k,tactics:configuration.tactics,
        rules:{...rules,soldierAI:configuration.rules.soldierAI}}});
    }
    const scene:BattleScenario=k==="E1"?{...cavalryScenario("K4"),armies:[
      prototypeArmy("blue",[["shield",20,480,640],["archer",15,480,770],["cavalry",15,865,715]]),
      prototypeArmy("red",[["shield",20,480,470],["archer",15,480,340],["cavalry",15,780,395]]),
    ]}:k==="T1"||k==="T2"||k==="T3"||k==="T4"||k==="T5" ?
      b1ReviewScenario(k):cavalryScenario(k as CavalryCase,key.endsWith("out"));
    const armies=scene.armies.map(a=>({...a,
      positions:key.endsWith("m")?Object.fromEntries(Object.entries(a.positions).map(([id,p])=>
        [id,{...p,x:prototypeWorld.width-p.x}])):a.positions,
      progress:{...a.progress,formations:a.progress.formations.map(f=>
        ({...f,kind:f.kind==="infantry"?"swordsman":f.kind}))}})) as unknown as BattleScenario["armies"];
    const battle=new ArmyBattle({...scenarioSetup(scene),configuration,seed,armies});
    for(const action of scene.commands??[]){
      assert(action.tick===0 && action.type==="testBlockers");
      assert(battle.changeTestBlockers([...action.obstacles]));
    }
    return battle;
  }
  // G7+1 and G7-1 rotate deployment slots, keeping roster and unit update order.
  const shift = key.endsWith("+1") ? 1 : key.endsWith("-1") ? -1 : 0;
  const no=Number(shift ? key.slice(1,-2) : key.slice(1));
  const stage=stages[no-1],map=field(stage.map),blue=defaults("blue");
  // Perturb slot allocation without changing roster, unit IDs or update order.
  const ids=blue.map(f=>f.formationId);
  const slots = shift ? [...ids.slice(shift), ...ids.slice(0,shift)] : ids;
  const layout=automatic(map,reverseBlue ? slots.reverse() : slots,"left");
  return new ArmyBattle({
    configuration, scene:{terrain:"plains"}, seed,
    armies:[deploy(blue,"left",map,layout),deploy(stage.army,"right",map,stage.positions)],
    policies:{stopOnElimination:true,unitProfile:(f,_role,_team,base)=>{
      const q=f.trialQuality;
      assert(base && q && q!==4);
      const m=trial.factors[q];
      return {basePower:1,stats:{...base,hp:base.hp*m.hp,damage:base.damage*m.damage,
        armor:base.armor*m.armor,interval:base.interval/m.frequency,speed:base.speed*m.speed}};
    }},
  });
}

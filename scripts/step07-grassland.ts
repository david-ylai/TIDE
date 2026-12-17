// Headless fixed deployments. No controller, save, rewards or player UI changes.
import { strict as assert } from "node:assert";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { automatic,field } from "../src/idlearmy/trial/field";
import { defaults,deploy } from "../src/idlearmy/trial/plain";
import { stages } from "../src/idlearmy/trial/campaign";
import { trial } from "../src/idlearmy/trial/settings";
import { step07Trial,v43B1Trial } from "../src/idlearmy/data/v43-tactics";

for (const no of [3,6,9]) for (const configuration of [v43B1Trial,step07Trial]) {
  const stage=stages[no-1],map=field(stage.map),blue=defaults("blue");
  const layout=automatic(map,blue.map(f=>f.formationId),"left");
  const b=new ArmyBattle({
    configuration, scene:{terrain:"plains"}, seed:43,
    armies:[deploy(blue,"left",map,layout),deploy(stage.army,"right",map,stage.positions)],
    policies:{stopOnElimination:true,unitProfile:(f,_role,_team,base)=>{
      const q=f.trialQuality;
      assert(base && q && q!==4);
      const m=trial.factors[q];
      return {basePower:1,stats:{...base,hp:base.hp*m.hp,damage:base.damage*m.damage,
        armor:base.armor*m.armor,interval:base.interval/m.frequency,speed:base.speed*m.speed}};
    }},
  });
  let previous=new Set<number>(),episodes=0,peak=0,standby=0,relief=0;
  while (b.acceptsCommands && b.tick<2400) {
    b.step();
    const size=new Map<number,number>(),alive=[0,0],claims=new Map<number,number>();
    for(const u of b.store.units) if(u.hp>0){
      size.set(u.squad,(size.get(u.squad)??0)+1);
      alive[u.team]++;
    }
    for(const s of b.squads) if(size.has(s.id)){
      const c=b.regimentalFormation.commands.get(s.regimentId!)!;
      if(c.standby) standby++;
      if(c.reliefTarget!==undefined) relief++;
      if(c.targetSquad!==undefined) claims.set(c.targetSquad,(claims.get(c.targetSquad)??0)+1);
    }
    const current=new Set<number>();
    for(const [id,n] of claims){
      const count=size.get(id);
      if(!count || count>2 || n<3 || alive[b.squads[id].team]<=count) continue;
      current.add(id);
      if(!previous.has(id)) episodes++;
      peak=Math.max(peak,n);
    }
    previous=current;
  }
  assert(b.result && !b.fault && !b.events.diagnostics.failures);
  console.log(JSON.stringify({no,version:configuration.version,ticks:b.tick,end:b.result.reason,episodes,peak,standby,relief}));
}

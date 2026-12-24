import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { reuseFront,type FrontPlan } from "../src/battle-core/front-schedule";
import { step0811CTrial as prior,step0811ETrial as trial } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import type { Soldier } from "../src/battle-core/domain";
import { stressBattle } from "./soldier-stress";

assert.equal(trial.version,"v43-soldiers-15-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>sandboxConfiguration(trial.version,prior.rulesVersion));
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,mountedRecovery:undefined}}}));

const soldier=(id:number)=>({id,hp:30} as Soldier);
const members=[soldier(0),soldier(1)],foes=[soldier(2),soldier(3)],ready=new Set([0]);
const plan:FrontPlan={tick:0,closeUp:false,stage:"engage",members,foes,ready};
const can=(id:number,tick:number,p=plan)=>reuseFront(p,id,tick,p.stage,false,members,ready,foes,false);
for(const [stage,period] of [["engage",4],["breakthrough",6]] as const){
  const p={...plan,stage};
  for(let t=1;t<period;t++){
    const ids=Array.from({length:period},(_,i)=>i);
    assert.deepEqual(ids.filter(i=>!can(i,t,p)),[period-t]);
  }
  assert(!can(1,period,p));
}
assert(can(0,1));
assert(!reuseFront(plan,0,1,"engage",false,members,ready,foes,true));
assert(!reuseFront(plan,0,1,"engage",true,members,ready,foes,false));
assert(!reuseFront(plan,0,1,"breakthrough",false,members,ready,foes,false));
assert(!reuseFront(plan,0,1,"engage",false,members,new Set(),foes,false));
assert(!reuseFront(plan,0,1,"engage",false,members.slice(1),ready,foes,false));
assert(!reuseFront(plan,0,1,"engage",false,members,ready,[soldier(4)],false));
foes[0].hp=0;
assert(!can(0,1));

type Factory=typeof stressBattle;
function complete(make:Factory,n:number){
  const b=make(n),hash=createHash("sha256");
  let fills=0;
  while(b.acceptsCommands && b.tick<2400){
    b.step();
    assert(!b.fault && !b.events.diagnostics.failures);
    fills+=b.describeFrontRank()?.filter(r=>r.state==="assigned").length??0;
    hash.update(JSON.stringify(b.store.units.map(u=>[u.hp,u.x,u.y,u.target,u.attackAt,u.chargeRound,u.chargeSpent])));
  }
  assert.equal(b.result?.reason,"elimination");
  return {ticks:b.tick,winner:b.result!.winnerArmyId,fills,digest:hash.digest("hex")};
}
function compare(makeD:Factory,makeE:Factory,ticks:number){
  const battles=[makeD(500),makeE(500)],times:number[][]=[[],[]];
  for(let i=0;i<ticks;i++)for(const j of i%2?[1,0]:[0,1]){
    const b=battles[j];
    assert(b.acceptsCommands);
    const start=performance.now();
    b.step();
    times[j].push(performance.now()-start);
    assert(!b.fault);
  }
  const stats=times.map(t=>({mean:t.reduce((a,x)=>a+x,0)/ticks,p95:t.slice().sort((a,b)=>a-b)[Math.ceil(.95*ticks)-1]}));
  console.log(JSON.stringify({ticks,stats,faster:times[1].filter((v,i)=>v<times[0][i]).length}));
}
if(process.argv[2]==="compare"){
  // Run with MOUNTED_RECOVERY=1 FRONT_SCHEDULE=1. D ignores the second flag.
  assert(process.env.MOUNTED_RECOVERY && process.env.FRONT_SCHEDULE);
  const d:Factory=(await import(process.argv[3])).stressBattle;
  const e:Factory=(await import(process.argv[4])).stressBattle;
  assert.equal(d(50).configuration.version,prior.version);
  assert.equal(e(50).configuration.version,trial.version);
  compare(d,e,20);
  compare(d,e,120);
}else{
  const n=Number(process.argv[2]??300);
  assert(stressBattle(50).configuration.version===trial.version);
  const first=complete(stressBattle,n);
  console.log({n,...first});
  assert.deepEqual(complete(stressBattle,n),first);
}

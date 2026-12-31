import { bowCorrection } from "../src/battle-core/soldier-ai/bow-approach";
import { AttackBudget } from "../src/battle-core/soldier-ai/attack-budget";
import assert from "node:assert/strict";
import { fixedBattle } from "./step08-scenes";
import { step0902RanksTrial as before, step0902CoverTrial as next } from "../src/idlearmy/data/v43-tactics";
import { DynamicTargeting } from "../src/battle-core/soldier-ai/dynamic-targeting";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";

assert.equal(next.version,"v43-soldiers-45-111111");
assert.equal(sandboxConfiguration(next.version,next.rulesVersion).configuration,next);
assert.throws(()=>validateConfiguration({...next,rules:{...next.rules,soldierAI:{
  ...next.rules.soldierAI!,bowRanks:undefined,
}}}));
assert.deepEqual(next.rules.balance,before.rules.balance);
assert.deepEqual(next.rules.cavalryTrial,before.rules.cavalryTrial);

for (const team of [0,1]) {
  const b=fixedBattle("G3",43,next);
  const units=b.store.units;
  const victim=units.find(u=>u.kind==="archer" && u.team===team)!;
  const helper=units.find(u=>u.squad===victim.squad && u!==victim)!;
  const rider=units.find(u=>u.kind==="cavalry" && u.team!==team)!;
  const other=units.find(u=>u.kind==="archer" && u.team!==team)!;
  const sign=team?1:-1;
  Object.assign(victim,{x:400,y:400});
  Object.assign(helper,{x:410,y:400,cooldown:0,attackAt:-1});
  Object.assign(rider,{x:400,y:400+70*sign,chargeArmed:true,target:victim.id});
  Object.assign(other,{x:410,y:400+45*sign});
  function choose(config:typeof next) {
    helper.target=other.id;
    b.index.rebuild([victim,helper,rider,other]);
    new DynamicTargeting(config.rules).update(helper,b.store,b.index,b.terrain,0,0);
    return helper.target;
  }
  assert.equal(choose(before),other.id);
  assert.equal(choose(next),rider.id);
  helper.attackAt=1;
  helper.attackTarget=other.id;
  assert.equal(choose(next),other.id);
  helper.attackAt=-1;
  rider.chargeArmed=false;
  assert.equal(choose(next),other.id);
  // Retest with an existing lock and enough committed arrows to cover the rider.
  const ai=new DynamicTargeting(next.rules);
  rider.chargeArmed=false;
  ai.update(helper,b.store,b.index,b.terrain,0,0);
  assert.equal(helper.target,other.id);
  rider.chargeArmed=true;
  const budget=new AttackBudget(next.rules);
  rider.hp=1;
  budget.commit(victim,rider,b.terrain,0);
  assert(budget.covered(rider));
  ai.update(helper,b.store,b.index,b.terrain,.05,1,budget);
  assert.equal(helper.target,other.id);
  ai.update(helper,b.store,b.index,b.terrain,.1,2);
  assert.equal(helper.target,rider.id);
  const r=helper.stats.radius;
  const trail=[{x:helper.x+r,y:400},{x:helper.x-2*r,y:400},{x:helper.x,y:400}];
  assert.equal(bowCorrection(helper,trail,r,0,()=>undefined,()=>true,true)?.travel,false);
  assert.equal(bowCorrection(helper,trail.slice(-1),r,0,()=>undefined,()=>true,true),undefined);
  helper.x=430;
  assert.equal(choose(next),other.id);
}

function replay(key:string,config:typeof next) {
  const b=fixedBattle(key,key==="G3"?43:0,config);
  let blocked=0,shots=0,riderHits=0,first=0,cover=0,wait235=0;
  const blockedById=new Map<number,number>();
  b.events.subscribe(e=>{
    if(e.sourceId===null || e.targetId===null) return;
    const u=b.store.require(e.sourceId),v=b.store.require(e.targetId);
    if(e.type==="damage" && e.amount>0 && u.kind==="cavalry" && v.kind==="archer") {
      riderHits++;
      first ||= e.tick;
    }
    if(e.type!=="attackStarted" || u.kind!=="archer") return;
    assert(v.hp>0 && v.team!==u.team && b.terrain.canAttack(u,v,true) &&
      Math.hypot(v.x-u.x,v.y-u.y)<=b.terrain.attackRange(u)+v.stats.radius);
    shots++;
    if(v.kind==="cavalry") cover++;
  });
  const history=[];
  while(b.acceptsCommands && b.tick<2400) {
    b.step();
    for(const u of b.store.units) {
      if(u.kind!=="archer" || u.hp<=0 || u.moving || u.attackAt>=0 ||
        b.time<u.cooldown || (u.control?.untilTick??0)>b.tick) continue;
      if(u.id===235) wait235++;
      if(u.movementWait!=="body") continue;
      blocked++;
      blockedById.set(u.id,(blockedById.get(u.id)??0)+1);
    }
    history.push({shots,blocked,wait235,cover,riderHits,first});
  }
  assert(b.result?.reason==="elimination" && !b.fault && !b.events.diagnostics.failures);
  return {history,win:b.result.winnerArmyId,blockedById};
}
for(const key of ["G3","E1","E1m","K4","K4m"]) {
  const a=replay(key,before),b=replay(key,next);
  const common=Math.min(a.history.length,b.history.length);
  if(key==="G3") {
    assert(b.history[common-1].blocked<a.history[common-1].blocked);
    assert(b.history[common-1].shots>=a.history[common-1].shots);
    assert((b.blockedById.get(238)??0)<(a.blockedById.get(238)??0));
  }
  for(const [i,r] of [a,b].entries()) {
    const full=r.history.at(-1)!;
    if(key.startsWith("K4")) assert(full.first>0 && full.first<89 && full.riderHits>0);
    console.log(JSON.stringify({key,version:44+i,win:r.win,ticks:r.history.length,common,
      matched:r.history[common-1],full,blocked238:r.blockedById.get(238)}));
  }
}

import assert from "node:assert/strict";
import { fixedBattle } from "./step08-scenes";
import { step0902PreviewTrial, step0902BowTrial, step0902SlotsTrial } from "../src/idlearmy/data/v43-tactics";
import { bowGaps } from "../src/battle-core/soldier-ai/bow-slots";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";

const next=step0902PreviewTrial;
assert.equal(next.version,"v43-soldiers-43-111111");
assert.equal(sandboxConfiguration(next.version,next.rulesVersion).configuration,next);
assert.throws(()=>validateConfiguration({...next,rules:{...next.rules,soldierAI:{
  ...next.rules.soldierAI!,bowSlots:undefined,
}}}));
assert.deepEqual(next.rules.balance,step0902SlotsTrial.rules.balance);

for (const team of [0,1]) {
  const b=fixedBattle("G3",43,next);
  const squad=b.squads.find(s=>s.kind==="archer" && s.team===team)!;
  const living=squad.members.slice(0,4).map(id=>b.store.require(id));
  const [rear,front]=living;
  const foe=b.store.units.find(u=>u.team!==team && u.kind==="archer")!;
  const sign=team ? 1 : -1;
  const reach=b.terrain.attackRange(rear)+foe.stats.radius;
  Object.assign(foe,{x:400,y:400+sign*(reach+6)});
  Object.assign(front,{x:404,y:400+sign*10,moving:false,attackAt:2,attackTarget:foe.id});
  Object.assign(rear,{x:400,y:400,moving:true,attackAt:-1,cooldown:0,
    intendedTravel:{x:0,y:sign*2},bowTrail:{quiet:0,points:Array.from({length:6},(_,i)=>({x:400,y:400+sign*(i-6)}))}});
  const plan=(preview=true)=>{
    b.index.rebuild([...living,foe]);
    return bowGaps([{squad,living,x:400,y:400}],new Set([squad.id]),b.terrain,b.index,
      1,.05,next.rules.balance.softCollision,()=>foe,id=>b.store.get(id),()=>false,preview);
  };
  assert.equal(plan(false).size,0);
  const gap=plan().get(rear.id);
  assert(gap && gap.x<rear.x && Math.hypot(foe.x-gap.x,foe.y-gap.y)<=reach);
  front.attackTarget=-1;
  assert.equal(plan().size,0);
  front.attackTarget=foe.id;
  front.moving=true;
  assert.equal(plan().size,0);
  front.moving=false;
  rear.attackAt=2;
  assert.equal(plan().size,0);
  rear.attackAt=-1;
  rear.bowTrail!.points.pop();
  assert.equal(plan().size,0);
}

function measure(key:string, config:typeof step0902SlotsTrial) {
  const b=fixedBattle(key,43,config);
  const bows=b.store.units.filter(u=>u.kind==="archer");
  let shots=0, alive=0, idle=0, blocked=0, ready235=0, claims=0;
  const history=[];
  b.events.subscribe(e=>{
    if(e.type!=="attackStarted" || e.sourceId===null) return;
    const u=b.store.require(e.sourceId);
    if(u.kind!=="archer") return;
    assert(e.targetId!==null);
    const v=b.store.require(e.targetId);
    assert(v.hp>0 && v.team!==u.team && b.terrain.canAttack(u,v,true) &&
      Math.hypot(v.x-u.x,v.y-u.y)<=b.terrain.attackRange(u)+v.stats.radius);
    shots++;
  });
  while(b.acceptsCommands && b.tick<2400) {
    b.step();
    for(const u of bows) {
      if(u.hp<=0) continue;
      alive++;
      if(u.bowTrail?.gap) {
        claims++;
        if(process.env.DETAIL) console.error(key,b.tick,u.id,u.bowTrail.stalled,u.moving,u.attackAt);
      }
      if(u.attackAt>=0 || (u.control?.untilTick??0)>b.tick || b.time<u.cooldown || u.moving) continue;
      idle++;
      if(u.movementWait==="body") blocked++;
      if(u.id===235) ready235++;
    }
    history.push({shots,alive,idle,blocked,ready235,claims});
  }
  assert(b.result?.reason==="elimination" && !b.fault && !b.events.diagnostics.failures);
  return history;
}
for(const key of ["G8","G10+1","G3"]) {
  const runs=[step0902BowTrial,step0902SlotsTrial,step0902PreviewTrial].map(c=>measure(key,c));
  const common=Math.min(...runs.map(r=>r.length));
  const [baseline,previous,current]=runs.map(r=>r[common-1]);
  if(key==="G8") {
    assert(current.shots>=baseline.shots && current.idle<previous.idle);
  } else if(key==="G10+1") {
    assert(current.claims>0 && current.shots>=previous.shots);
  } else {
    assert(current.shots>=previous.shots && current.blocked<=previous.blocked);
  }
  for(const [i,r] of runs.entries()) console.log(JSON.stringify({
    key,version:41+i,ticks:r.length,common,matched:r[common-1],full:r.at(-1),
  }));
}

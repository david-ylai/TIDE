import assert from "node:assert/strict";
import { fixedBattle } from "./step08-scenes";
import { step0902PreviewTrial, step0902RanksTrial } from "../src/idlearmy/data/v43-tactics";
import { bowRanks } from "../src/battle-core/soldier-ai/bow-ranks";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";

const next=step0902RanksTrial;
assert.equal(next.version,"v43-soldiers-44-111111");
assert.equal(sandboxConfiguration(next.version,next.rulesVersion).configuration,next);
assert.throws(()=>validateConfiguration({...next,rules:{...next.rules,soldierAI:{
  ...next.rules.soldierAI!,bowPreview:undefined,
}}}));
assert.deepEqual(next.rules.balance,step0902PreviewTrial.rules.balance);

for(const team of [0,1]) {
  const b=fixedBattle("G3",43,next);
  const squad=b.squads.find(s=>s.kind==="archer" && s.team===team)!;
  const living=squad.members.slice(0,4).map(id=>b.store.require(id));
  const [rear,front]=living;
  const foe=b.store.units.find(u=>u.team!==team && u.kind==="archer")!;
  const sign=team ? 1 : -1;
  const reach=b.terrain.attackRange(rear)+foe.stats.radius;
  Object.assign(foe,{x:400,y:400+sign*(reach+5)});
  Object.assign(front,{x:400,y:400+sign*8,moving:false,attackAt:-1,target:foe.id,cooldown:1.5});
  Object.assign(rear,{x:400,y:400,moving:false,attackAt:-1,cooldown:0,
    movementWait:"body",bowTrail:{quiet:0,points:[],stalled:.35}});
  const plan=(order=living)=>{
    b.index.rebuild([...order,foe]);
    return bowRanks([{squad,living:order,x:400,y:400}],new Set([squad.id]),b.terrain,b.index,
      1,.05,next.rules.balance.softCollision,new Map(),(u,range)=>
        Math.hypot(u.x-foe.x,u.y-foe.y)<=range+foe.stats.radius ? foe : undefined,
      id=>b.store.get(id),()=>false);
  };
  assert.equal(plan().size,0);
  rear.bowTrail!.stalled=.4;
  assert.equal(plan(living.slice(0,3)).size,0);
  const moves=plan();
  assert.deepEqual(moves,plan([...living].reverse()));
  const advance=moves.get(front.id);
  assert(advance && advance.x!==front.x && (advance.y-front.y)*sign>0);
  front.attackAt=1.4;
  assert(!plan().has(front.id));
  front.attackAt=-1;
  front.cooldown=1.05;
  assert(!plan().has(front.id));
  Object.assign(front,advance);
  const slot=plan().get(rear.id);
  assert(slot && slot.x===rear.x && Math.hypot(slot.x-foe.x,slot.y-foe.y)<=reach);
}

function measure(key:string, config:typeof step0902RanksTrial) {
  const b=fixedBattle(key,key==="E1m"?0:43,config);
  const bows=b.store.units.filter(u=>u.kind==="archer");
  const shooters=new Set<number>();
  let shooting=0, peak=0, shots=0, alive=0, idle=0, blocked=0, ready235=0, claims=0;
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
    shooters.add(u.id);
  });
  while(b.acceptsCommands && b.tick<2400) {
    b.step();
    const active=bows.filter(u=>u.hp>0 && u.attackAt>=0).length;
    shooting+=active; peak=Math.max(peak,active);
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
    history.push({shots,alive,idle,blocked,ready235,claims,shooting,peak,unique:shooters.size});
  }
  assert(b.result?.reason==="elimination" && !b.fault && !b.events.diagnostics.failures);
  return history;
}
for(const key of ["G3","E1m","G8","G10+1","G9+1"]) {
  const runs=[step0902PreviewTrial,step0902RanksTrial].map(c=>measure(key,c));
  const common=Math.min(...runs.map(r=>r.length));
  const [before,after]=runs.map(r=>r[common-1]);
  if(key==="G3") assert(after.ready235<before.ready235 && after.shots>=before.shots);
  if(key==="E1m" || key==="G10+1") assert(after.blocked<before.blocked && after.shots>=before.shots);
  for(const [i,r] of runs.entries()) console.log(JSON.stringify({
    key,version:43+i,ticks:r.length,common,matched:r[common-1],full:r.at(-1),
  }));
}

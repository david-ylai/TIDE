import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811HCTrial as trial,step0811HBTrial as old } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { penetrationLimit } from "../src/battle-core/soldier-ai/charge-momentum";
import { followStep, nextContact } from "../src/battle-core/soldier-ai/charge-follow";
import { afterImpact } from "../src/battle-core/soldier-ai/charge-waves";

assert.equal(trial.version,"v43-soldiers-21-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,momentumRunup:undefined}}}));
for(const [e,want] of [[0,0],[24.99,0],[25,10],[49.99,10],[50,20],[74.99,20],[75,25],[89.99,25],[90,30],[100,30]])
  assert.equal(penetrationLimit(e,10),want);

const rules=trial.rules;
function scene(kind:string,hp=100,config=trial){
  const b=stressBattle(125,config), units=b.store.units;
  const u=units.find(v=>!v.team && v.kind==="cavalry")!;
  const first=units.find(v=>v.team && (v.meleeStyle==="shield"?"shield":v.kind)===kind)!;
  const [second,third]=units.filter(v=>v.team && v.kind==="archer" && v!==first);
  Object.assign(u,{x:450,y:500,heading:0,chargeDistance:58,chargeArmed:true,
    attackAt:.05,attackTarget:first.id,cooldown:2});
  for(const [i,v] of [first,second,third].entries())Object.assign(v,{
    x:450,y:488-14*i,hp:i?100:hp,facing:Math.PI,heading:Math.PI,cooldown:2,
    attackAt:v.kind==="cavalry" ? .15 : -1,chargeArmed:v.kind==="cavalry",chargeDistance:v.kind==="cavalry"?58:0});
  const hits:number[]=[];
  b.events.subscribe(e=>{if(e.type==="chargeImpact" && e.sourceId===u.id)hits.push(e.targetId!);});
  b.index.rebuild(units);
  b.combat.tick(.05,1);
  assert.deepEqual(hits,[first.id]);
  return {b,u,first,second,third,hits};
}

for(const [kind,energy] of [["shield",40],["infantry",70],["archer",85],["spearman",60],["cavalry",10]] as const){
  const {b,u}=scene(kind);
  const m=b.combat.observeChargeMomentum();
  assert.equal(m.history()[0].after,energy);
  const speedCap=u.stats.speed*(1+rules.cavalryTrial!.speedGain)*6/rules.balance.hz;
  if(energy<25)assert(!u.followThrough && !u.coast);
  else{
    assert.equal(u.followThrough?.remaining,Math.min(speedCap,penetrationLimit(energy,u.stats.radius*2)));
    assert.equal(u.followThrough?.until,7);
  }
  assert.equal(m.state(u.id)?.residual,energy<25?0:energy);
}
assert(scene("cavalry",100,old).u.followThrough);
assert.equal(scene("shield",1).b.combat.observeChargeMomentum().history()[0].after,58);
assert.equal(scene("archer",1).b.combat.observeChargeMomentum().history()[0].after,95.5);

function chain(config:typeof trial){
  const {b,u,first,second,third,hits}=scene("archer",1,config);
  const run=u.followThrough!;
  const budget=run.remaining;
  for(let t=2;t<=7 && u.followThrough;t++){
    u.prevX=u.x;u.prevY=u.y;
    assert(followStep(u,t,config.rules,b.terrain,b.index));
    b.index.rebuild(b.store.units);
    b.combat.tick(t/20,t);
  }
  assert.deepEqual(hits,[first.id,second.id]);
  assert(!u.followThrough && second.hp<100 && third.hp===100);
  assert.equal(u.chargeRound,1);
  if(config===trial){
    const samples=b.combat.observeChargeMomentum().history();
    assert.equal(samples[1].before,samples[0].after);
    assert.equal(samples[1].after,80.5);
    assert.equal(u.coast?.until,7);
    assert(500-u.y+u.coast!.remaining<=budget+1e-6);
    assert.equal(b.combat.observeChargeMomentum().state(u.id)?.residual,0);
    assert(!b.events.diagnostics.failures);
  }
  return second.hp;
}
assert.equal(chain(trial),chain(old));
{
  const {u,b,second}=scene("archer",1);
  const previous=u.followThrough!;
  u.followThrough=undefined;
  previous.remaining=1;
  afterImpact(u,second,true,b.index,rules,90,previous);
  assert.equal(u.coast?.remaining,1);
  afterImpact(u,second,true,b.index,rules,24,previous);
  assert(!u.coast);
}
{
  const {b,u,first,second}=scene("archer");
  const run=u.followThrough!;
  Object.assign(first,{x:443,y:490});
  Object.assign(second,{x:457,y:490});
  Object.assign(u,{moving:true,prevX:450,prevY:502,intendedTravel:{x:0,y:-2}});
  b.index.rebuild(b.store.units);
  assert.equal(nextContact(u,b.index,b.terrain,rules)?.id,second.id);
  // A body on the centerline still physically stops the rider.
  Object.assign(first,{x:450,y:495});
  b.index.rebuild(b.store.units);
  assert(!followStep(u,2,rules,b.terrain,b.index));
  assert(!followStep(u,run.until+1,rules,b.terrain,b.index));
  u.intendedTravel={x:0,y:0};
  assert.equal(nextContact(u,b.index,b.terrain,rules),undefined);
}
for(const [hp,energy,degrees,want,dense] of [[100,85,25,0,0],[1,95.5,25,25,0],[100,85,15,15,0],[100,85,15,0,1]]){
  const {b,u,first,second}=scene("archer",hp);
  const a=degrees*Math.PI/180;
  Object.assign(second,{x:450+24*Math.sin(a),y:500-24*Math.cos(a)});
  const rest=b.store.units.filter(v=>v!==first && v!==second && v!==u);
  for(const v of rest)v.x=650;
  if(dense)for(const [i,v] of rest.slice(0,3).entries())Object.assign(v,{x:430+i*14,y:514});

  b.index.rebuild(b.store.units);
  afterImpact(u,first,false,b.index,rules,energy);
  assert(Math.abs(u.followThrough!.heading-want*Math.PI/180)<1e-8);
}
{
  const {b,u,second,hits}=scene("archer",1);
  const initial=second.hp;
  Object.assign(u,{moving:true,prevX:450,prevY:502,intendedTravel:{x:0,y:-2}});
  Object.assign(second,{x:450,y:488});
  b.index.rebuild(b.store.units);
  b.combat.tick(.4,8);
  assert.equal(second.hp,initial);
  assert.equal(hits.length,1);
  assert(!u.followThrough);
}
for(const mode of ["brace","mutual","lethal"]){
  const b=stressBattle(250,trial),units=b.store.units;
  const pair=[0,1].map(team=>units.find(u=>u.team===team && u.kind==="cavalry")!);
  for(const [i,u] of pair.entries())Object.assign(u,{x:450,y:500-i*12,heading:i?Math.PI:0,
    hp:mode==="lethal"?1:100,chargeDistance:58,chargeArmed:true,attackAt:.05,
    attackTarget:pair[1-i].id,cooldown:2});
  if(mode==="brace")Object.assign(units.find(u=>u.team===1 && u.kind==="spearman")!,
    {x:450,y:486,heading:Math.PI,brace:{heading:Math.PI,readyAt:0}});
  b.index.rebuild(units);
  b.combat.tick(.05,1);
  const trace=b.combat.observeChargeMomentum().history();
  if(mode==="brace")assert(trace.some(s=>s.contact==="brace" && s.after===0));
  else{
    assert.equal(trace.length,2);
    assert(trace.every(s=>s.contact==="mutual" && Math.abs(s.after-(mode==="lethal"?37:10))<1e-8));
    assert(pair.every(u=>!u.followThrough && !u.coast));
  }
}
console.log("H-C contact costs, distance, steering, obstruction, damage, brace and mutual hits passed");

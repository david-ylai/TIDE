import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811HDTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { createBattleKernel } from "../src/battle-core/kernel";
import { followStep } from "../src/battle-core/soldier-ai/charge-follow";
import { stunTicks } from "../src/battle-core/soldier-ai/charge-momentum";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";

assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.deepEqual([75,74.9,50,49.9,25,24.9].map(stunTicks),[0,1,1,2,2,3]);
const kernel=createBattleKernel(trial.rules);
function contact(){
  const b=stressBattle(125,trial);
  const u=b.store.units.find(v=>!v.team && v.kind==="cavalry")!;
  const [a,c]=b.store.units.filter(v=>v.team && v.kind==="archer");
  for(const v of b.store.units)if(v!==u && v!==a && v!==c)v.x=650;
  Object.assign(u,{x:450,y:500,heading:0,hp:100,chargeDistance:58,chargeArmed:true,attackAt:.05,attackTarget:a.id,cooldown:2});
  Object.assign(a,{x:450,y:488,hp:1,cooldown:2});
  Object.assign(c,{x:450,y:474,hp:100,cooldown:2});
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  assert.equal(u.followThrough?.until,7);
  return {b,u,c};
}
for(const expiry of [4,8]){
  const {b,u,c}=contact();
  const saved={...u.followThrough};
  u.control={untilTick:expiry,immuneUntilTick:12};
  for(let t=2;t<expiry;t++){
    b.combat.tick(t/20,t);
    if(t<7)assert.deepEqual(u.followThrough,saved);
  }
  if(expiry===8)assert(!u.followThrough);
  else{
    for(let t=4;t<=7 && u.followThrough;t++){
      u.prevX=u.x;u.prevY=u.y;
      assert(followStep(u,t,trial.rules,b.terrain,b.index));
      b.index.rebuild(b.store.units);
      b.combat.tick(t/20,t);
    }
    assert(c.hp<100 && !u.followThrough);
  }
}
for(const [x,y,d,keep] of [[450,480,5,false],[430,500,5,true],[450,480,3,true]] as const){
  const {b,u,c}=contact();
  Object.assign(c,{x,y});
  kernel.motion.displaceFrom(c,u,d,b.terrain);
  assert.equal(!!u.followThrough,keep);
  b.store.hurt(u,500,.1);
  assert(!u.followThrough && !u.coast);
}
for(const [angle,ticks] of [[0,0],[90,1],[120,2],[180,3]]){
  const b=stressBattle(250,trial);
  const riders=[0,1].map(team=>b.store.units.find(u=>u.team===team && u.kind==="cavalry")!);
  for(const [i,u] of riders.entries())Object.assign(u,{x:450,y:500-12*i,heading:i*Math.PI,
    chargeHeading:i*angle*Math.PI/180,hp:100,chargeDistance:58,chargeArmed:true,
    attackAt:.05,attackTarget:riders[1-i].id,cooldown:2});
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  for(const u of riders){
    assert.equal(u.control?.untilTick??1,1+ticks);
    assert.equal(u.chargeRound,1);
    assert(!u.followThrough);
  }
}
console.log("H-D passed");

import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811GTrial as trial,step0811FContactTrial as previous } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";

assert.equal(trial.version,"v43-soldiers-19-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>sandboxConfiguration(trial.version,previous.rulesVersion));
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,pairedCharge:true}}}));

function duel(hp:number[],reverse=false,mode="both"){
  const b=stressBattle(250,trial),units=b.store.units;
  const riders=[0,1].map(team=>units.find(u=>u.team===team && u.kind==="cavalry")!);
  const [a,c]=riders;
  const p=units.find(u=>u.team===1 && u.kind==="spearman")!;
  const impacts:number[]=[],damage:number[]=[],blocks:number[]=[],events:string[]=[];
  for(const [i,u] of riders.entries())Object.assign(u,{x:450,y:500-i*12,heading:i?Math.PI:0,hp:hp[i],
    chargeDistance:58,chargeArmed:true,attackAt:.05,attackTarget:riders[1-i].id,cooldown:2});
  if(mode==="late")c.attackAt=.1;
  if(mode==="turn")c.heading=0;
  if(mode==="short")c.chargeDistance=0;
  if(mode==="control")c.control={untilTick:5,immuneUntilTick:10};
  if(mode==="pike")Object.assign(p,{x:450,y:486,heading:Math.PI,brace:{heading:Math.PI,readyAt:0}});
  b.events.subscribe(e=>{
    if(e.targetId!==a.id && e.targetId!==c.id)return;
    events.push(e.type);
    if(e.type==="chargeImpact")impacts.push(e.sourceId!);
    if(e.type==="damage")damage.push(e.amount);
    if(e.type==="chargeBlocked")blocks.push(e.targetId);
  });
  if(reverse)Object.defineProperty(b.store,"units",{value:Object.freeze([...units].reverse())});
  b.index.rebuild(units);
  b.combat.tick(.05,1);
  assert(!b.events.diagnostics.failures);
  if(mode==="both"){
    assert.deepEqual(impacts,[a.id,c.id]);
    assert.equal(damage.length,2);
    assert(events.indexOf("knockback")>events.lastIndexOf("damage"));
    assert(events.indexOf("controlApplied")<0 || events.indexOf("controlApplied")>events.lastIndexOf("damage"));
    assert(!events.includes("attackCancelled"));
    for(const u of riders){
      assert(u.chargeSpent && u.chargeRound===1 && u.attackAt<0 && u.chargeDistance===0);
      if(!u.hp)assert(!u.followThrough && !u.coast);
    }
    if(a.hp)assert(a.y>500);
    if(c.hp)assert(c.y<488);
    b.combat.tick(.1,2);
    assert.equal(impacts.length,2);
  }else if(mode==="pike"){
    assert.deepEqual(blocks,[a.id]);
    assert(!impacts.includes(a.id));
  }else assert.deepEqual(impacts,[a.id]);
  return riders.map(u=>[u.hp,u.y]);
}
for(const hp of [[100,100],[1,100],[100,1],[1,1]]){
  const result=duel(hp);
  assert.deepEqual(duel(hp,true),result);
  for(const [i,[left]] of result.entries())assert(hp[i]===1?left===0:left>0 && left<100);
}
for(const mode of ["late","short","control","turn","pike"])duel([100,100],false,mode);
console.log("Reciprocal, lethal, unilateral and braced encounters passed");

// Start the real windups so a death listener would cancel the other attack
// if either ID were still pending when the first rider dies.
for(const n of [125,250]){
  const b=stressBattle(n,trial);
  const riders=[0,1].map(team=>b.store.units.find(u=>u.team===team && u.kind==="cavalry")!);
  const started:number[]=[],hits:number[]=[],cancelled:number[]=[];
  for(const [i,u] of riders.entries())Object.assign(u,{x:450,y:500-i*12,hp:1,
    heading:i?Math.PI:0,chargeDistance:58,chargeArmed:true,target:riders[1-i].id,cooldown:0});
  b.events.subscribe(e=>{
    if(!riders.some(u=>u.id===e.sourceId))return;
    if(e.type==="attackStarted")started.push(e.attackId);
    if(e.type==="attackHit" && e.attackId!==null)hits.push(e.attackId);
    if(e.type==="attackCancelled" && e.attackId!==null)cancelled.push(e.attackId);
  });
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  assert.equal(started.length,2);
  assert.equal(riders[0].attackAt,riders[1].attackAt);
  const tick=Math.ceil(riders[0].attackAt*20);
  b.combat.tick(tick/20,tick);
  assert(!b.events.diagnostics.failures);
  assert.equal(riders.filter(u=>u.hp<=0).length,n===250?2:1);
  assert.equal(cancelled.length,n===250?0:1);
  assert.deepEqual([...hits,...cancelled].sort(),started.sort());
}

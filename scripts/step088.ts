import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step089Trial, step088Trial } from "../src/idlearmy/data/v43-tactics";
import { DynamicTargeting, beatsLock } from "../src/battle-core/soldier-ai/dynamic-targeting";
const tested=process.env.DISTRIBUTE ? step089Trial : step088Trial;

assert(!beatsLock(120,100,false));
assert(beatsLock(120.01,100,false));
assert(beatsLock(101,100,true));
assert(!beatsLock(100,100,true));

function scene(kind:"shield"|"swordsman"|"spearman"|"archer"|"cavalry") {
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration:tested,
    armies:[prototypeArmy("blue",[[kind,15,220,700],["archer",15,330,700]]),
      prototypeArmy("red",[["shield",15,220,495],["cavalry",15,820,155],["archer",15,650,155]])]});
  const u=b.store.units[0], ally=b.store.units.find(v=>v.team===0 && v.squad!==u.squad)!;
  const red=b.store.units.filter(v=>v.team===1);
  const a=red[0], v=kind==="cavalry"?red.find(x=>x.kind==="archer")!:
    kind==="spearman"||kind==="archer"?red.find(x=>x.kind==="cavalry")!:red[1];
  u.heading=0; u.x=450; u.y=500;
  a.x=444; v.x=456; a.y=v.y=489; a.heading=v.heading=Math.PI;
  const ai=new DynamicTargeting(tested.rules);
  b.index.rebuild(b.store.units);
  b.index.changeTarget(u,a.id);
  const run=(tick:number)=>{
    b.index.rebuild(b.store.units);
    ai.update(u,b.store,b.index,b.terrain,tick/20,tick);
    return u.target;
  };
  return {b,u,a,v,ally,ai,run};
}

for(const kind of ["shield","swordsman","spearman","archer","cavalry"] as const) {
  const {u,v,a,ally,run}=scene(kind);
  if(kind==="shield") v.target=ally.id;
  if(kind==="swordsman") {v.heading=0;v.y=494;}
  if(kind==="spearman" || kind==="archer") {v.chargeArmed=true;v.target=u.id;}
  assert.equal(run(0),v.id,kind);
  assert.notEqual(a.id,v.id);
}
{
  const {a,v,ally,run}=scene("shield");
  assert.equal(run(0),a.id);
  v.target=ally.id;
  assert.equal(run(4),a.id);
  assert.equal(run(5),v.id);
  v.hp=0;
  assert.equal(run(6),a.id);
}
{
  const {u,a,v,ai,run}=scene("shield");
  assert.equal(run(0),a.id);
  ai.hurt({unit:u,sourceId:v.id,damage:1,killed:false,time:.05,charge:false});
  assert.equal(run(1),v.id);
  u.attackAt=1;u.attackTarget=v.id;v.hp=0;
  assert.equal(run(2),v.id);
  assert.equal(u.attackTarget,v.id);
}
for(const event of ["front","blocked"]) {
  const {u,a,v,ally,run}=scene("shield");
  if(event==="front") v.y=300;
  assert.equal(run(0),a.id);
  v.target=ally.id;
  if(event==="front") v.y=489;
  else u.movementWait="body";
  assert.equal(run(1),v.id,event);
  v.y=300;
  assert.equal(run(2),a.id);
}
{
  const {b,u,v,a,ally}=scene("shield");
  v.target=ally.id;
  u.cooldown=.1;
  b.combat.tick(.05,1);
  assert.equal(u.target,a.id);
  assert(u.attackAt<0);
  b.combat.tick(.1,2);
  assert.equal(u.attackTarget,v.id);
  assert(u.attackAt>.1);
  b.store.hurt(u,1,.15,{sourceId:a.id});
  b.combat.tick(.15,3);
  assert.equal(u.attackTarget,v.id);
}
{
  // Both targets have identical threat. Movement may propose the other
  // opponent, but equal scores must not oscillate on each refresh.
  const {b,u,v,a,run}=scene("shield");
  assert.equal(run(0),a.id);
  for(let tick=1;tick<=20;tick++) {
    b.index.changeTarget(u,v.id);
    assert.equal(run(tick),a.id);
  }
}
console.log("Role priorities, review cadence, threshold, emergencies, cooldown, windup and stable ties passed.");

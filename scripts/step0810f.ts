import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step0810FTrial as configuration,step0810ETrial } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { createCharge } from "../src/battle-core/charge";
import { createTiming } from "../src/battle-core/timing";
import { createMotion } from "../src/battle-core/motion";
import { coastLength,coastStep } from "../src/battle-core/soldier-ai/charge-waves";
import type { Soldier } from "../src/battle-core/domain";

const {rules}=configuration;
const charge=createCharge(rules,createTiming(rules)),motion=createMotion(rules,charge);
const dt=1/rules.balance.hz;
assert.equal(configuration.version,"v43-soldiers-11-111111");
assert.equal(sandboxConfiguration(configuration.version,configuration.rulesVersion).configuration,configuration);
assert.throws(()=>validateConfiguration({...configuration,rules:{...rules,
  soldierAI:{...rules.soldierAI!,cavalryLanes:undefined}}}));
assert.equal(rules.balance.chargeRunup,58);
assert.deepEqual(rules.soldierAI?.impact,{bonus:30,second:.75,ticks:6,stun:3});

// Isolate a single rider. The normal movement, collision and combat loops run.
// Only the victims are scripted. Each group keeps one live member.
function drill(revisit=false,profile=configuration){
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration:profile,armies:[
    prototypeArmy("blue",[["cavalry",15,480,790]]),
    prototypeArmy("red",[["archer",15,480,625],["archer",15,480,445],["archer",15,480,265]])]});
  const u=b.store.units[0],seen=new Set<number>();
  for(const v of b.store.units){
    if(seen.has(v.squad) || (revisit && seen.size===2)){b.store.hurt(v,v.hp,0);continue;}
    seen.add(v.squad);
    v.x=v.prevX=480;v.y=v.prevY=790-(seen.size-1)*175;
    if(v.team){v.hp=revisit?200:1;v.control={untilTick:500,immuneUntilTick:0};}
  }
  b.index.rebuild(b.store.units);
  const hits:number[]=[],targets:number[]=[],ready:number[]=[];
  b.events.subscribe(e=>{
    if(e.sourceId!==u.id)return;
    if(e.type==="chargeReady")ready.push(e.tick);
    if(e.type!=="chargeImpact")return;
    assert(e.targetId!==null);
    hits.push(e.tick);targets.push(e.targetId);
    if(profile===configuration)assert.equal(u.chargeRound,hits.length);
  });
  let shifted=false;
  while(b.acceptsCommands && b.tick<240 && hits.length<3){
    b.step();
    assert(!b.fault && !b.events.diagnostics.failures);
    if(u.coastingStep || u.followThrough)assert.equal(u.chargeDistance,0);
    if(revisit && hits.length===1 && !shifted){
      const foe=b.store.units[targets[0]];
      foe.y=foe.prevY=420;
      b.index.rebuild(b.store.units);
      shifted=true;
    }
    if(revisit && hits.length===2)break;
  }
  if(profile===configuration){
    assert.equal(hits.length,revisit?2:3);
    assert.equal(new Set(targets).size,revisit?1:3);
    for(let i=1;i<hits.length;i++){
      const interval=(hits[i]-hits[i-1])*dt;
      assert(interval>=u.stats.interval && interval<5);
      assert(ready[i]>hits[i-1] && ready[i]<hits[i]);
    }
  } else assert.equal(hits.length,1);
  console.log({version:profile.version,revisit,hits,targets,ready});
}
drill();
drill(true);
drill(false,step0810ETrial);

const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration});
const {terrain,index}=b;
function fresh():Soldier{
  return {...b.store.units[0],x:480,y:620,heading:0,chargeGoal:{x:480,y:350},
    chargeSpent:true,chargeReadyAt:5,chargeDistance:0,chargeArmed:false,attackAt:-1};
}
function move(u:Soldier,x:number,y:number,actualX=x,actualY=y){
  u.prevX=u.x;u.prevY=u.y;u.x+=actualX;u.y+=actualY;
  u.intendedTravel={x,y};u.moving=true;
  motion.settleMotion([u],terrain,dt,1);
}
for(const total of [57.99,58,58.01]){
  const u=fresh();
  for(let i=0;i<15;i++)move(u,0,-3.6);
  move(u,0,-(total-54));
  assert.equal(charge.canCharge(u,1,terrain),total>=58);
}
{
  const u=fresh();
  for(let i=0;i<30;i++){
    move(u,0,-3);move(u,0,3);
    move(u,3,0);move(u,-3,0);
  }
  assert.equal(u.chargeDistance,0);
  move(u,0,-3,0,0);
  move(u,0,0,0,-4);
  move(u,0,-.5);
  assert.equal(u.chargeDistance,0);
  u.followThrough={first:2,until:10,remaining:5,heading:0};
  move(u,0,-4);
  assert.equal(u.chargeDistance,0);
  u.followThrough=undefined;
  u.control={untilTick:22,immuneUntilTick:30};
  move(u,0,-4);
  assert.equal(u.chargeDistance,0);
  u.control=undefined;
  move(u,0,-4);
  assert.equal(u.chargeDistance,4);
  motion.displaceFrom({...u,y:u.y+30},u,10,terrain);
  assert.equal(u.chargeDistance,0);
}
{
  const u=fresh(),d=2*u.stats.radius;
  assert.deepEqual([coastLength(d,true,false,0),coastLength(d,false,true,1),
    coastLength(d,false,false,1),coastLength(d,true,true,4)],[1.75*d,1.25*d,.75*d,.25*d]);
  u.coast={heading:0,total:d*1.75,remaining:d*1.75};
  const blocker=b.store.units[1];
  blocker.x=u.x;
  blocker.y=u.y-(terrain.friendlyRadius(u)+terrain.friendlyRadius(blocker))*rules.balance.softCollision;
  index.rebuild([u,blocker]);
  assert(!coastStep(u,terrain,index,rules,dt,()=>true));
  index.rebuild([u]);
  let last=Infinity;
  while(u.coast){
    const y=u.y;
    assert(coastStep(u,terrain,index,rules,dt,()=>true));
    assert(y-u.y>0 && y-u.y<last);
    last=y-u.y;
  }
  assert(620-u.y>=1.5*d && 620-u.y<=2*d);
}

// Unscripted movement and damage after thinning the initial rosters. A rider
// can complete a new run before its old formation's last opponent is dead.
function field(kind:"swordsman"|"archer",riders:number,defenders:number) {
  const battle=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration,armies:[
    prototypeArmy("blue",[["cavalry",15,480,790]]),
    prototypeArmy("red",[[kind,15,480,625],[kind,15,480,420],[kind,15,480,215]])]});
  const counts=new Map<number,number>();
  for(const v of battle.store.units){
    const count=counts.get(v.squad)??0;
    counts.set(v.squad,count+1);
    if(count>=(v.team?defenders:riders))battle.store.hurt(v,v.hp,0);
  }
  battle.index.rebuild(battle.store.units);
  const rounds=new Map<number,{round:number;tick:number;targets:Set<number>}>();
  let repeated=false,second=false;
  battle.events.subscribe(e=>{
    if(e.type!=="chargeImpact" || e.sourceId===null || e.targetId===null)return;
    const round=battle.store.units[e.sourceId].chargeRound!,prior=rounds.get(e.sourceId);
    if(prior?.round===round){
      assert(e.tick-prior.tick<=6 && prior.targets.size===1 && !prior.targets.has(e.targetId));
      prior.targets.add(e.targetId);
      if(round>1)second=true;
    }else{
      assert.equal(round,(prior?.round??0)+1);
      if(prior && (e.tick-prior.tick)*dt<5)repeated=true;
      rounds.set(e.sourceId,{round,tick:e.tick,targets:new Set([e.targetId])});
    }
  });
  while(battle.acceptsCommands && battle.tick<350){
    battle.step();
    assert(!battle.fault && !battle.events.diagnostics.failures);
  }
  assert(repeated && second);
  console.log({kind,riders,defenders,repeated,second});
}
field("swordsman",16,3);
field("archer",4,4);

{
  const pikes=new ArmyBattle({...scenarioSetup(cavalryScenario("K5")),configuration});
  let blocks=0;
  pikes.events.subscribe(e=>{
    if(e.type!=="chargeBlocked" || e.targetId===null)return;
    const stopped=pikes.store.units[e.targetId];
    assert(!stopped.chargeArmed && !stopped.coast && !stopped.followThrough);
    assert.equal(stopped.chargeDistance,0);
    assert.equal(stopped.chargeReadyAt,0);
    assert(!charge.canCharge(stopped,pikes.time,pikes.terrain));
    blocks++;
  });
  while(pikes.acceptsCommands && pikes.tick<350)pikes.step();
  assert(blocks>0 && !pikes.fault && !pikes.events.diagnostics.failures);
  console.log({blocks});
}

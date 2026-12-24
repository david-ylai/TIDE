import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811HGTrial as trial,step0811HFTrial as prior } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { shieldWall,frontalShield } from "../src/battle-core/soldier-ai/shield-wall";
import { impactEnergy } from "../src/battle-core/soldier-ai/charge-momentum";
import { breachAxis } from "../src/battle-core/soldier-ai/breakthrough-plan";
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,soldierAI:{
  ...trial.rules.soldierAI!,pikeInterception:undefined}}}));
const near=(n:number,w:number)=>assert(Math.abs(n-w)<1e-7,n+" vs "+w);
function scene(config=trial){
  const b=stressBattle(125,config),units=b.store.units;
  for(const u of units){u.x=700;u.cooldown=5;}
  const [v,left,right,one,two,three]=units.filter(u=>u.team===1 && u.meleeStyle==="shield");
  const rider=units.find(u=>!u.team && u.kind==="cavalry")!;
  Object.assign(rider,{x:450,y:512,heading:0,chargeDistance:58,chargeArmed:true,attackAt:.05,attackTarget:v.id});
  for(const [i,u] of [v,left,right,one,two,three].entries())Object.assign(u,{
    x:450+[0,-10,10,0,0,0][i],y:500-[0,0,0,10,20,30][i],hp:100,heading:Math.PI,facing:Math.PI});
  return {b,units,v,left,right,one,two,three,rider};
}
{
  const {b,units,v,left,right,one,two,rider}=scene();
  const read=()=>shieldWall(v,units,b.terrain,.05);
  assert(frontalShield(v,rider,trial.rules));
  assert(!frontalShield(v,{x:470,y:500},trial.rules));
  assert(!frontalShield(v,{x:450,y:480},trial.rules));
  near(read().reduction,.525);
  const extra={...v,id:800,x:440,y:490};
  near(shieldWall(v,[...units,extra],b.terrain,.05).reduction,.55);
  assert.equal(read().extra,20);
  assert.deepEqual(read().rear.map(u=>u.id),[one.id,two.id]);
  assert.deepEqual(read(),shieldWall(v,[...units].reverse(),b.terrain,.05));
  left.hp=0;
  assert.equal(read().extra,10);
  right.heading=0;
  assert.equal(read().extra,0);
  one.control={untilTick:3,immuneUntilTick:5};
  assert.equal(read().rear.length,0);
  near(read().reduction,0);
  near(impactEnergy(100,"shield",Math.PI,0,true,false,20),44);
  near(impactEnergy(100,"shield",Math.PI,0,false,false,40),20);
  near(impactEnergy(100,"sword",Math.PI,0,false,false,20),70);
}
function strike(config:typeof trial,mode:string){
  const {b,units,v,left,right,one,two,three,rider}=scene(config);
  const hits:number[]=[],damage:number[]=[],pushed=new Set<number>();
  if(mode==="single")for(const u of [left,right,one,two,three])u.x=700;
  if(mode==="back")v.heading=v.facing=0;
  if(mode==="killed")v.hp=1;
  if(mode==="reversed")Object.defineProperty(b.store,"units",{value:Object.freeze([...units].reverse())});
  b.events.subscribe(e=>{
    if(e.type==="chargeImpact")hits.push(e.targetId!);
    if(e.type==="damage")damage.push(e.targetId!);
    if(e.type==="knockback" && e.amount>0)pushed.add(e.targetId!);
  });
  b.index.rebuild(units);
  b.combat.tick(.05,1);
  assert(!b.events.diagnostics.failures);
  assert.deepEqual(hits,[v.id]);
  assert.deepEqual(damage,[v.id]);
  assert.equal(three.y,470);
  assert(!one.control && !two.control && !three.control);
  const sample=b.combat.observeChargeMomentum().history()[0];
  if(config===trial && (mode==="wall" || mode==="reversed")){
    assert.equal(sample.wallCost,20);
    assert(!rider.followThrough && !rider.coast);
    assert(pushed.has(one.id) && pushed.has(two.id));
    assert(490-one.y>480-two.y && 480-two.y>0);
    assert(500-v.y<=4.75+1e-7);
  }
  if(mode==="killed")assert(!pushed.size);
  return {hp:v.hp,after:sample.after,travel:500-v.y,first:one.y,second:two.y};
}
const wall=strike(trial,"wall"),solo=strike(trial,"single");
assert.deepEqual(wall,strike(trial,"reversed"));
assert.equal(wall.hp,solo.hp);
assert.equal(wall.hp,strike(prior,"wall").hp);
near(wall.after,20);near(solo.after,40);
assert(wall.travel<solo.travel);
near(strike(trial,"back").after,85);
near(strike(trial,"killed").after,44);
{
  const {b,v,left,right,rider}=scene();
  const center={x:450,y:600},forward={x:0,y:-1};
  Object.assign(rider,center);
  const other={...v,id:900,x:475};
  const aim=breachAxis([rider],center,forward,v,[v,left,right,other],b.terrain,1,58,()=>0,trial.rules);
  assert(aim.x>0,"prefer the unsupported shield over the centre of the wall");
}
console.log("H-G wall, support depth, propagation, damage parity and route choice passed");

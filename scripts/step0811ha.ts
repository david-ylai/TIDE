import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811GTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { angleFactor,impactEnergy,stunTicks,ChargeMomentum } from "../src/battle-core/soldier-ai/charge-momentum";

const near=(value:number,want:number)=>assert(Math.abs(value-want)<1e-8,value+" vs "+want);
for(const [i,want] of [.25,.35,.55,.8,1].entries())near(angleFactor(i*Math.PI/4),want);
near(angleFactor(-Math.PI/8),.3);
for(const [i,body] of (["archer","sword","shield","spearman"] as const).entries()){
  near(impactEnergy(100,body,Math.PI,0,false),[85,70,40,60][i]);
  near(impactEnergy(100,body,Math.PI,0,true),[95.5,85,58,60][i]);
}
near(impactEnergy(100,"spearman",0,0,true,true),0);
near(impactEnergy(25,"shield",Math.PI,0,false),0);
for(const [angle,speed,want] of [[Math.PI,1,10],[Math.PI,1/3,40],[0,0,55],[0,1,75]])
  near(impactEnergy(100,"cavalry",angle,speed,false),want);
near(impactEnergy(100,"cavalry",Math.PI,1,true),37);
assert.deepEqual([100,75,74.99,50,49.99,25,24.99,0].map(stunTicks),[0,0,1,1,2,2,3,3]);
const impact=trial.rules.soldierAI!.impact!;
assert.deepEqual([impact.bonus,impact.second,impact.ticks],[30,.75,6]);

for(const mode of ["mutual","brace","lethal","first"]){
  const b=stressBattle(250,trial),units=b.store.units;
  const obs=b.combat.observeChargeMomentum();
  const pair=[0,1].map(team=>units.find(u=>u.team===team && u.kind==="cavalry")!);
  for(const [i,u] of pair.entries())Object.assign(u,{x:450,y:500-i*12,heading:i?Math.PI:0,
    hp:mode==="lethal"?1:100,chargeDistance:58,chargeArmed:true,attackAt:i && mode==="first" ? .1 : .05,
    attackTarget:pair[1-i].id,cooldown:2});
  if(mode==="brace")Object.assign(units.find(u=>u.team===1 && u.kind==="spearman")!,
    {x:450,y:486,heading:Math.PI,brace:{heading:Math.PI,readyAt:0}});
  b.index.rebuild(units);
  b.combat.tick(.05,1);
  const log=obs.history();
  if(mode==="brace")assert(log.some(s=>s.contact==="brace" && !s.after));
  else if(mode==="first")assert.equal(log[0].contact,"first");
  else{
    assert.deepEqual(log.map(s=>s.contact),["mutual","mutual"]);
    for(const s of log){
      near(s.after,mode==="lethal"?37:10);
      assert.equal(obs.state(s.rider)?.residual??0,0);
    }
  }
}

const test=stressBattle(125,trial),units=test.store.units;
const rider=units.find(u=>u.kind==="cavalry")!;
const [one,two]=units.filter(u=>u.team!==rider.team && u.kind==="archer");
const obs=new ChargeMomentum(trial.rules);
rider.heading=0;
one.facing=two.facing=Math.PI;
for(const [delta,same,allowed] of [[6,false,true],[7,false,false],[1,true,false]] as const){
  rider.followThrough=undefined;
  obs.begin(units,1);
  obs.record(rider,one,"first");
  rider.followThrough={first:one.id,heading:0,until:7,remaining:10};
  obs.end(units);
  assert.equal(obs.state(rider.id)?.residual,85);
  obs.begin(units,1+delta);
  obs.record(rider,same?one:two,"second");
  assert.equal(obs.history().at(-1)?.eligible,allowed);
  assert.equal(obs.state(rider.id)?.residual,0);
  obs.record(rider,two,"second");
  assert(!obs.history().at(-1)?.eligible);
}
for(let i=10;i<300;i++){
  obs.begin(units,i);
  obs.record(rider,one,"first");
}
assert.equal(obs.history().length,256);
assert.equal(obs.history()[0].tick,44);
obs.finish();
assert.equal(obs.state(rider.id),undefined);

const base=stressBattle(125,trial),shadow=stressBattle(125,trial);
const trace=shadow.combat.observeChargeMomentum();
const events:string[][]=[[],[]];
for(const [i,b] of [base,shadow].entries())b.events.subscribe(e=>{
  events[i].push(JSON.stringify(e,(key,v)=>key==="sessionId"?undefined:key==="eventId"?v.slice(v.indexOf(":")):v));
});
for(let t=0;t<160;t++){
  base.step();
  shadow.step();
  assert.deepEqual(shadow.store.units,base.store.units);
  assert.deepEqual(events[1],events[0]);
  events[0].length=events[1].length=0;
}
assert(trace.history().some(e=>e.contact==="first"));
assert(trace.history().some(e=>e.contact==="second"));
assert(!base.events.diagnostics.failures && !shadow.events.diagnostics.failures);
console.log("H-A passed, 160 identical ticks, observed contacts",trace.history().length);

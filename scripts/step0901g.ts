import { SiegeAI, type SiegeSnapshot } from "../src/battle-core/soldier-ai/siege-ai";
import type { SiegeSoldier } from "../src/battle-core/soldier-ai/siege-config";
import type { Engine } from "../src/battle-core/soldier-ai/siege-engine";
import assert from "node:assert/strict";
import { step0811CourseTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { SiegeCity, type CityActor, type CityMap } from "../src/battle-core/soldier-ai/siege-city";
import { PassageRouter, type Entrant } from "../src/battle-core/soldier-ai/siege-routing";

const street:CityMap={nodes:[{id:"l",x:0,y:0,z:0},{id:"r",x:10,y:0,z:0}],
  links:[{id:"alley",from:"l",to:"r",width:1}],buildings:[]};
const terrain={open:true,blocked:new Set<string>(),collapsed:new Set<string>(),breaches:new Set<string>(),free:new Map()};
const ids=(n:number)=>Array.from({length:n},(_,i)=>i);
function contest(reverse:boolean,intermittent=false) {
  const city=new SiegeCity(trial.rules,street);
  const contenders:CityActor[]=ids(20).map(id=>({id,kind:"infantry",defender:id>=10,
    regiment:id,width:1,node:id<10?"l":"r",goal:id<10?"r":"l",foes:[],range:1}));
  const winners:number[]=[];
  for(let t=0;t<100;t++){
    if(intermittent) {
      const full=city.plan(contenders,{...terrain,free:new Map([["alley",0]])});
      assert(![...full.values()].some(o=>o.action==="move"));
    }
    const results=city.plan(reverse?[...contenders].reverse():contenders,terrain);
    const moves=[...results].filter(([,o])=>o.action==="move");
    assert.equal(moves.length,1);
    winners.push(moves[0][0]);
  }
  return winners;
}
const winners=contest(false);
assert.deepEqual(winners,contest(true));
console.log("contested grants by ID",ids(20).map(i=>winners.filter(id=>id===i).length));
assert.deepEqual(contest(false,true),winners);
const lanes=["a","b"].map(id=>({id,gate:false,width:1,freeWidth:1,predictedBreak:5,defenseTicks:0,queueTicks:0}));
function staging(reverse:boolean){
  const routes=lanes.map(p=>({passage:p.id,travelTicks:0}));
  const horse:Entrant={id:1,regiment:1,role:"cavalry",width:1,waitSince:0,routes:reverse?routes.reverse():routes};
  return new PassageRouter().plan(0,false,new Set(),lanes,[horse]).get(1);
}
console.log("staging for equal ETA",staging(false),staging(true));
assert.deepEqual(staging(false),staging(true));
assert(ids(20).every(i=>winners.filter(id=>id===i).length===5));

const base=(alive:number[],foes:number[]):SiegeSnapshot=>({
  alive:new Set(alive),defendersAlive:new Set(foes),onWall:new Map(),paused:new Set(),
  sites:new Map(),requests:[],wall:[],engines:[],bodies:[],entrants:[],passages:[],forces:[],
  streets:terrain,progress:[],cityActors:[],clear:()=>true,inside:false,
  combatPossible:false,breakthroughPossible:false
});
const engine:Engine={id:3000,x:0,y:0,kind:"ballista",hp:1,damage:100,
  range:80,minRange:2,reloadTicks:60,flightTicks:2,radius:0};
function ladderWave(collapse:boolean,reverse:boolean) {
  const roster=ids(1000).map(id=>({id,kind:"infantry" as const,squad:Math.floor(id/25)}));
  const walls=["north","south"].map(id=>({id,length:50}));
  const sites=ids(200).map(i=>({id:String(i),section:walls[i%2].id,x:i*2,y:0,heightInSoldiers:6}));
  const sim=new SiegeAI(trial.rules,street,"normal",1000,walls,roster,sites,
    walls.map(({id})=>({id,kind:"wall",maxHp:100,x:20,y:0,value:1})));
  for (const s of sites) {
    assert.equal(sim.reserve(Math.floor(Number(s.id)/5),[{site:s.id,travel:0,defense:0,
      congestion:0,crowding:0,danger:0,detour:0}]),s.id);
  }
  const f=base(ids(1000),ids(1000).map(i=>1000+i));
  f.breakthroughPossible=true;
  f.sites=new Map(sites.map((s,i)=>[s.id,{exitFree:true,
    builders:ids(2).map(j=>({id:i*5+j,distance:1}))}]));
  const queue=roster.map(u=>({id:u.id,routes:ids(5).map(j=>({
    site:String(u.squad*5+j),travel:0,danger:0}))}));
  if (reverse) queue.reverse();
  const onWall=new Map<number,string>();
  const events:number[]=[];
  for(let t=0;t<120;t++){
    if(t===48 && collapse) f.engines=[engine,{...engine,id:3001}];
    const r=sim.step(t,[],hits=>{
      assert(!hits.damage.size);
      if(collapse && t===50) assert.equal(hits.newlyBroken.size,2);
      if(collapse && t===66) assert.equal(hits.newlyPassable.size,2);
      return {...f,onWall,requests:queue.filter(q=>!onWall.has(q.id)),
        passages:walls.map(w=>({id:w.id,gate:false,width:5,freeWidth:5,queueTicks:0,defenseTicks:0}))};
    });
    assert(r.phase==="active");
    if(t===29) assert(sites.every(s=>sim.ladder(s.id)?.complete));
    const occupied=new Set<number>();
    for (const s of sites) {
      const l=sim.ladder(s.id);
      if (!l) {assert(collapse && t>=50);continue;}
      assert(l.climbing.length<=4);
      for(const id of [...l.queue,...l.climbing.map(c=>c.id)]){
        assert(!occupied.has(id) && !onWall.has(id));
        assert.equal(Math.floor(id/25),l.owner);
        occupied.add(id);
      }
    }
    if(t===50 && collapse) {
      assert.equal(r.front.dropAtBreach.size,600);
      assert(!occupied.size && !r.front.assignments.size);
    }
    for(const [id,section] of r.front.landed) {
      assert(!onWall.has(id) && !occupied.has(id));
      onWall.set(id,section);
      events.push(t,id);
    }
    if(collapse) assert.equal(r.front.gate.releaseCavalry,t>=66);
    else {assert.equal(r.front.gate.open,onWall.size>=400); if(t===77) assert(r.front.gate.open);}
  }
  assert.equal(onWall.size,collapse?0:1000);
  return events;
}
assert.deepEqual(ladderWave(false,false),ladderWave(false,true));
ladderWave(true,false);
console.log("40 formations, 200 simultaneous ladders, 1000 landings, 600 safe drop orders on two collapses");

function passageWave(reverse:boolean) {
  const entrants:Entrant[]=ids(1000).map(id=>({id,regiment:Math.floor(id/25),
    role:id%5===0?"cavalry":"sword",width:1,waitSince:0,
    routes:lanes.map(l=>({passage:l.id,travelTicks:0,chargeReady:true}))}));
  const router=new PassageRouter();
  const pending=new Set(ids(1000));
  const trace:string[]=[];
  const openings=lanes.map(l=>({...l,width:5,freeWidth:5}));
  for(let t=0;pending.size && t<150;t++) {
    const orders=router.plan(t,false,new Set(["a","b"]),openings,
      (reverse?[...entrants].reverse():entrants).filter(u=>pending.has(u.id)));
    const used=new Set<string>();
    for (const [id,o] of orders) {
      if (o.action!=="enter") continue;
      const slot=o.passage+"-"+o.offset;
      assert(!used.has(slot) && pending.delete(id));
      assert.equal(o.charge,id%5===0);
      assert.equal(t<20,id%5===0);
      used.add(slot);
      trace.push(t+"/"+id+"/"+slot);
    }
    assert.equal(used.size,10);
  }
  assert(!pending.size);
  return trace;
}
assert.deepEqual(passageWave(false),passageWave(true));
console.log("200 riders and 800 infantry, two passages, no oversubscription or order dependence");

for(const kind of ["archer","cavalry","engine"] as const) {
  const roster:SiegeSoldier[]=kind==="engine"?[]:[{id:1,kind,squad:1}];
  const sim=new SiegeAI(trial.rules,street,"small",1,[],roster,[],[]);
  const f=base(roster.map(s=>s.id),[9]);
  if(kind==="engine") f.engines=[engine];
  for(let t=0;t<=40;t++){
    const r=sim.step(t,[],()=>f);
    assert(r.phase==="active" && r.front.gate.sortie===(t===40));
  }
}
const stationary=new SiegeAI(trial.rules,street,"normal",1,[],[{id:1,kind:"archer",squad:1}],[],[]);
const duel=base([1],[9]);
duel.combatPossible=true;
duel.wall=[{id:1,kind:"archer",defender:false,ready:true,range:30,damage:1,slots:[],
  targets:[{id:9,distance:12,visible:true,hp:1,task:"archer",inReach:false}]}];
for(let t=0;t<100;t++) {
  const r=stationary.step(t,[],()=>duel);
  assert(r.phase==="active" && !r.front.gate.preparingSortie && r.front.wall.get(1)?.action==="shoot");
}
console.log("No-contact cavalry, archer and engine sorties at 2s; ranged combat keeps gate shut");

// Apply synthetic one-point volleys from both armies at the same tick boundary.
// Each actor has exactly one adjacent opponent. The last volley lands at the time limit.
function duration(total:number,reverse:boolean) {
  const half=total/2;
  const troops=ids(half).map(id=>({id,kind:"infantry" as const,squad:Math.floor(id/25)}));
  const sim=new SiegeAI(trial.rules,street,"large",half,[],troops,[],[]);
  const f=base(ids(half),ids(half).map(i=>i+half));
  f.inside=true;
  f.combatPossible=true;
  const hp=ids(total).map(()=>40);
  const actors:CityActor[]=ids(total).map(id=>({id,node:id<half?"l":"r",
    defender:id>=half,regiment:Math.floor(id/25),kind:"infantry",width:1,range:10,
    foes:[{id:(id+half)%total,node:id<half?"r":"l"}]}));
  f.cityActors=reverse?actors.reverse():actors;
  let incoming:number[]=[];
  for(let t=0;t<=1800;t++){
    const result=sim.step(t,[],()=>{
      for(const id of incoming) hp[id]--;
      const snapshot={...f,progress:incoming.length?["damage" as const]:[]};
      if(incoming.length) {
        snapshot.alive=new Set([...f.alive].filter(id=>hp[id]>0));
        snapshot.defendersAlive=new Set([...f.defendersAlive].filter(id=>hp[id]>0));
      }
      incoming=[];
      return snapshot;
    });
    if(t===1800){
      assert(result.phase==="finished" && result.result.simultaneous && result.result.winner==="defender");
      assert(hp.every(h=>h===0));
      return;
    }
    assert(result.phase==="active" && result.city.size===total && !result.front.gate.sortie);
    for(const [id,o] of result.city) {
      assert(o.action==="melee" && o.target===(id+half)%total);
      if(t%45===44) incoming.push(o.target);
    }
  }
}
for(const n of [100,500,1000]) {
  duration(n,false);
  duration(n,true);
  console.log(n,"90s reciprocal volleys × 2 passed");
}

// Equal-sized lists may refer to different targets or to the same enemy after movement.
const dynamic=new SiegeAI(trial.rules,street,"small",3,[],
  [1,2].map(id=>({id,kind:"infantry",squad:1})),[],[]);
const state=base([1,2],[9,10,11]);
for(let t=0;t<4;t++) {
  const foes=[{id:9,node:"l"},{id:10,node:"r"}];
  const other=t===0 ? foes : t===1 ? foes.map(f=>({...f})) :
    t===2 ? [{id:11,node:"l"},{id:10,node:"r"}] : [{id:9,node:"r"},{id:10,node:"l"}];
  const actors:CityActor[]=[foes,other].map((list,i)=>({id:i+1,kind:"infantry",regiment:1,width:1,
    range:1,defender:false,node:"l",foes:list}));
  const r=dynamic.step(t,[],()=>({...state,cityActors:actors}));
  assert(r.phase==="active");
  const o=r.city.get(2);
  assert(o?.action==="melee" && o.target===[9,9,11,10][t]);
}
const isolated=new SiegeAI(trial.rules,street,"small",1,[],[{id:1,kind:"cavalry",squad:1}],[],[]);
const stranded=base([1],[9]);
for(let tick=0;tick<=1800;tick++){
  const r=isolated.step(tick,[],()=>stranded);
  if(tick===1800) assert(r.phase==="finished" && r.result.reason==="timeLimit" && r.result.winner==="defender");
  else assert(r.phase==="active" && r.front.gate.sortie===(tick>=40));
}
console.log("Distinct target lists, transient congestion and 90s unreachable fallback passed");

import assert from "node:assert/strict";
import { step0811CourseTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { SiegeCity, advanceStreet, type CityActor, type CityMap, type StreetState }
  from "../src/battle-core/soldier-ai/siege-city";
import { SiegeRecovery, SiegeCommand, type Opportunity, type Force }
  from "../src/battle-core/soldier-ai/siege-command";
import { siegeLimitTicks, resolveSiege } from "../src/battle-core/soldier-ai/siege-resolution";
import { SiegeAI, type SiegeSnapshot } from "../src/battle-core/soldier-ai/siege-ai";

const map:CityMap = {
  nodes:[{id:"a",x:0,y:0,z:0},{id:"b",x:12,y:0,z:0},{id:"c",x:0,y:6,z:0},
    {id:"d",x:12,y:6,z:0},{id:"top",x:15,y:0,z:4,section:"wall"}],
  links:[{id:"direct",from:"a",to:"b",width:3},{id:"left",from:"a",to:"c",width:3},
    {id:"across",from:"c",to:"d",width:2},{id:"right",from:"d",to:"b",width:2},
    {id:"steps",from:"b",to:"top",width:1,stairs:true}],
  buildings:[{x:5,y:-2,width:2,height:4,roof:999},{x:-1,y:2,width:2,height:1,roof:3,decoration:true}]
};
const terrain: StreetState={open:true,breaches:new Set(),collapsed:new Set(),blocked:new Set(),free:new Map()};
const city=new SiegeCity(trial.rules,map);
const man: CityActor={id:1,regiment:"red",kind:"infantry",width:1,defender:false,node:"a",range:2,
  foes:[{id:9,node:"b"}]};
const order=(a:CityActor,s=terrain)=>city.plan([a],s).get(a.id)!;
const around=order(man);
assert(around.action==="move" && around.step.to.id==="c");
assert.equal(order({...man,range:50}).action,"move");
assert.equal(order(man,{...terrain,blocked:new Set(["left"])}).action,"search");
const rider=order({...man,kind:"cavalry",heading:{x:1,y:0}});
assert(rider.action==="move" && !rider.keepCharge);
const archer:CityActor={...man,kind:"archer",range:20};
assert.equal(order(archer).action,"move");
const alternate=order({...archer,foes:[...man.foes,{id:10,node:"c"}]});
assert(alternate.action==="shoot" && alternate.target===10);
assert(!city.canShoot(map.nodes[0],map.nodes[1]));
const low=new SiegeCity(trial.rules,{...map,buildings:[{...map.buildings[0],roof:.01}]});
assert(low.canShoot(map.nodes[0],map.nodes[1]));
const climb={...man,node:"b",foes:[{id:9,node:"top"}]};
const up=order(climb);
assert(up.action==="move" && up.step.speed===.75 && up.step.columns===1);
const midway=advanceStreet(up.step,0,2);
assert(!midway.arrived && midway.distance===1.5 && midway.z===1.2);
assert.equal(advanceStreet(up.step,0,2,true).distance,1.2);
assert(advanceStreet(up.step,3,10).arrived);
const down=order({...man,node:"top",defender:true,kind:"archer"});
assert(down.action==="move" && down.step.speed===.85);
for (const kind of ["engine","cavalry"] as const)
  assert.equal(order({...climb,kind}).action,"search");
assert.equal(order({...climb,defender:true}).action,"search");
assert.equal(order(climb,{...terrain,collapsed:new Set(["wall"])}).action,"search");
assert.equal(order({...climb,range:5},{...terrain,free:new Map([["steps",0]])}).action,"melee");
const two=city.plan([{...climb,id:2},climb],terrain);
assert.equal(two.get(1)?.action,"move");
assert.equal(two.get(2)?.action,"wait");
assert.equal(order({...climb,kind:"archer"}).action,"search");
assert.equal(order({...climb,kind:"archer"},{...terrain,controlled:new Set(["wall"])}).action,"move");
const sweep=city.plan([man,{...man,id:2},{...man,id:3}],terrain);
assert.equal([...sweep.values()].filter(o=>o.action==="move").length,2);
const sealed=new SiegeCity(trial.rules,{...map,buildings:[],links:[{...map.links[0],gate:true}]});
assert.equal(sealed.plan([man],{...terrain,open:false}).get(1)?.action,"search");
assert.equal(sealed.plan([man],terrain).get(1)?.action,"move");
const avoid=low.plan([{...man,stuck:true,avoidLink:"direct"}],terrain).get(1);
assert(avoid?.action==="move" && avoid.step.link==="left");

const stop=new SiegeRecovery();
const names=["normal","refreshTargets","reroute","loosenRanks","reassign","checkStalemate"];
for(let t=0;t<=200;t++) {
  const recovery=stop.update(t,[]);
  assert.equal(recovery.stage,names[Math.floor(t/40)]);
  assert.equal(recovery.changed,t>0 && t%40===0);
}
assert.equal(stop.update(201,["loading"]).stage,"normal");
assert.throws(()=>stop.update(203,[]));
const command=new SiegeCommand();
const route:Opportunity={mission:"assault",objective:"west",capacity:5,travelTicks:10,
  pressure:3,losses:0,progress:1,visible:true};
const guard:Opportunity={...route,mission:"protect",engine:88,objective:"catapult"};
const force:Force={regiment:"a",defender:false,role:"sword",strength:5,engaged:false,
  options:[route,guard,{...route,objective:"east",losses:1},{...route,objective:"hidden",pressure:99,visible:false}]};
const facts={gateOpen:false,breaches:new Set<string>(),help:new Set([88]),sortie:false,reassign:false,inside:false};
const jobs=command.assign([force,{...force,regiment:"b"},{...force,regiment:"c"},
  {...force,regiment:"d",engaged:true},{...force,regiment:"e",defender:true}],facts);
assert.equal(jobs.get("a")?.objective,"catapult");
assert.equal(jobs.get("b")?.objective,"west");
assert.equal(jobs.get("c")?.objective,"east");
assert.equal(jobs.get("d")?.action,"continue");
assert.equal(jobs.get("e")?.action,"reserve");
assert.equal(command.assign([force],{...facts,sortie:true}).get("a")?.action,"field");
assert.equal(command.assign([{...force,options:[{...route,mission:"flank",pinned:false}]}],
  {...facts,gateOpen:true}).get("a")?.action,"search");

assert.equal(siegeLimitTicks,1800);
assert.equal(resolveSiege(1799,1,1),undefined);
assert.equal(resolveSiege(1800,1,1)?.reason,"timeLimit");
assert.equal(resolveSiege(1800,1,0)?.winner,"attacker");
assert.equal(resolveSiege(1800,0,0)?.winner,"defender");
assert.equal(resolveSiege(12,0,1)?.winner,"defender");
assert.throws(()=>resolveSiege(1,-1,1));

const battle=()=>new SiegeAI(trial.rules,map,"normal",1,[{id:"wall",length:10}],
  [{id:1,squad:1,kind:"infantry"}],[],[]);
const frame:SiegeSnapshot={
  alive:new Set([1]),defendersAlive:new Set([9]),onWall:new Map(),paused:new Set(),
  breakthroughPossible:false,combatPossible:false,sites:new Map(),requests:[],
  wall:[{id:9,defender:true,kind:"archer",section:"wall",range:10,damage:10,ready:true,
    targets:[],slots:[],stairs:"steps"}],engines:[],bodies:[],clear:()=>true,passages:[],entrants:[],
  forces:[force],progress:[],streets:terrain,cityActors:[man],inside:false
};
const siege=battle();
for(let t=0;t<=80;t++) {
  const r=siege.step(t,[],()=>({...frame,progress:t===39?["building"]:[]}));
  assert(r.phase==="active");
  assert.equal(r.front.gate.sortie,t>=80);
  if (t===80) {
    assert.equal(r.front.wall.get(9)?.action,"descend");
    assert.equal(r.tasks.get("a")?.action,"field");
  }
}
let calls=0;
const end=siege.step(81,[],()=>{ calls++;return {...frame,alive:new Set(),defendersAlive:new Set()}; });
assert(end.phase==="finished" && end.result.simultaneous && end.result.winner==="defender");
assert.equal(siege.step(82,[],()=>{calls++;return frame;}).phase,"finished");
assert.equal(calls,1);
const engine={id:10,kind:"ballista" as const,x:0,y:0,damage:50,range:100,minRange:1,
  flightTicks:1,reloadTicks:10,radius:0,hp:1};
const target={id:9,x:15,y:0,defender:true,hp:50,vx:0,vy:0,radius:1};
for (const survives of [true,false]) {
  const clash=battle();
  const machine={...frame,alive:new Set<number>(),engines:[engine],bodies:[target],wall:[],cityActors:[]};
  const first=clash.step(200,[target],()=>machine);
  assert(first.phase==="active" && first.front.fire.shots.length===1);
  const last=clash.step(201,[target],hits=>{
    assert.equal(hits.damage.get(9),50);
    return {...machine,engines:survives?[engine]:[],defendersAlive:new Set()};
  });
  assert(last.phase==="finished" && last.result.winner===(survives?"attacker":"defender"));
}
const timed=battle();
for(let t=0;t<=1800;t++) {
  const r=timed.step(t+30,[],()=>({...frame,combatPossible:true,progress:["approach"]}));
  if(t<1800) assert(r.phase==="active" && !r.front.gate.sortie);
  else assert(r.phase==="finished" && r.result.reason==="timeLimit" && r.result.winner==="defender");
}
const stale=battle();
let audits=0;
for(let t=0;t<=241;t++){
  const r=stale.step(t,[],()=>({...frame,breakthroughPossible:true,reassess:()=>{
    audits++;return {breakthroughPossible:false,combatPossible:false};
  }}));
  assert(r.phase==="active" && r.front.gate.sortie===(t===241));
}
assert.equal(audits,41);
const stranded=battle();
for(let t=0;t<=41;t++) {
  const r=stranded.step(t,[],()=>({...frame,onWall:new Map([[1,"wall"]])}));
  assert(r.phase==="active" && r.front.gate.reason==="climb");
  assert(!r.city.has(1));
  assert.equal(r.front.wall.get(9)?.action,t===41?"descend":"hold");
}
console.log("F.7–9 streets, stairs, command, recovery, simultaneous impacts and 90-second resolution passed");

import assert from "node:assert/strict";
import { wallOrders, coveredDamage, type WallActor, type WallTarget } from "../src/battle-core/soldier-ai/siege-wall";
import { SiegeEngines, damageStage, type Structure, type Engine, type Body } from "../src/battle-core/soldier-ai/siege-engine";
import { PassageRouter, formationOffsets, type Entrant, type Passage } from "../src/battle-core/soldier-ai/siege-routing";
import { SiegeFront } from "../src/battle-core/soldier-ai/siege-front";

const landing: WallTarget = {id:7,hp:10,task:"landing",distance:109,visible:true,inReach:false};
const builder: WallTarget = {...landing,id:8,task:"builder",distance:60};
const close = {...landing,inReach:true,distance:1};
const bow: WallActor = {id:101,defender:true,section:"w",kind:"archer",ready:true,damage:10,
  targets:[builder,landing],range:100,slots:[],stairs:"stairs"};
const safe = {id:"rear",section:"w",rank:2 as const,safe:true,travel:2,shot:true};
const slot = {...safe,id:"front",rank:1 as const};
const foot: WallActor = {...bow,id:6,kind:"infantry",defender:false,targets:[],slots:[slot,safe]};
const plan = (actors: WallActor[]) => wallOrders("small",actors,new Set(),new Set());
const volley = plan([{...bow,id:102},bow]);
assert.deepEqual(volley.get(101),{action:"shoot",target:7,strike:true});
assert.deepEqual(volley.get(102),{action:"shoot",target:8,strike:true});
assert.equal(plan([{...bow,targets:[{...landing,visible:false}]}]).get(101)?.action,"hold");
assert.equal(plan([{...bow,targets:[close],slots:[safe]}]).get(101)?.action,"move");
assert.equal(plan([{...bow,targets:[close]}]).get(101)?.action,"descend");
assert.equal(plan([{...bow,targets:[close],stairs:undefined}]).get(101)?.action,"melee");
assert.equal(plan([{...foot,targets:[close],ready:false}]).get(6)?.action,"melee");
const ranks=plan([foot,{...foot,id:9,kind:"spearman"}]);
assert.deepEqual(ranks.get(6),{action:"move",slot:"front"});
assert.deepEqual(ranks.get(9),{action:"move",slot:"rear"});
assert.equal(coveredDamage(100,"outsideFront"),70);
assert.equal(coveredDamage(100,"outsideSide"),85);
assert.equal(coveredDamage(100,"level"),100);
assert.deepEqual([100,75,50,25,0].map(x=>damageStage(x,100)),["intact","light","heavy","critical","destroyed"]);

const gate: Structure = {id:"g",kind:"gate",x:60,y:0,maxHp:80,value:1};
const wall: Structure = {...gate,id:"w",kind:"wall",maxHp:40,value:10,x:30};
const stone: Engine = {id:1,kind:"catapult",x:0,y:0,hp:10,damage:40,minRange:5,range:100,
  reloadTicks:2,flightTicks:2,radius:10,threatened:true};
const bolt: Engine = {...stone,id:2,kind:"ballista"};
const victim: Body = {id:50,x:10,y:0,hp:100,defender:true,radius:1,vx:10,vy:0};
const clear = () => true;
const artillery = new SiegeEngines([wall,gate]);
for(let t=0;t<=4;t++) {
  const hits=artillery.impacts(t,[victim]);
  assert.equal(hits.gateBrokenNow,t===4);
  assert.equal(hits.damage.size,0);
  const result=artillery.fire(false,[stone],[victim],clear);
  assert(result.help.has(1));
  if(t%2) assert.equal(result.shots.length,0);
  else assert.equal(result.shots[0].structure,t===4?"w":"g");
}
const split=new SiegeEngines([wall,{...gate,maxHp:40}]);
split.impacts(0,[]);
const salvo=split.fire(false,[{...stone,id:3},bolt,stone],[victim],clear);
assert.deepEqual(salvo.shots.map(s=>s.structure),["g","w"]);
assert.equal(split.status("g")?.predictedBreak,2);
const field=new SiegeEngines([]);
field.impacts(0,[]);
const shell=field.fire(true,[stone],[victim],clear).shots[0];
assert.deepEqual(shell.aim,{x:11,y:0});
field.impacts(1,[]);
field.fire(true,[{...stone,hp:0}],[victim],clear);
const splash=field.impacts(2,[{...victim,x:11},{...victim,id:51,x:16},
  {...victim,id:52,x:11,defender:false},{...victim,id:53,x:21}]);
assert.deepEqual([...splash.damage],[[50,40],[51,20]]);
const direct=new SiegeEngines([]);
direct.impacts(0,[]);
direct.fire(true,[bolt],[victim],clear);
direct.impacts(1,[]);
assert.equal(direct.impacts(2,[{...victim,x:11},{...victim,id:51,x:11}]).damage.size,1);

const main: Passage = {id:"g",gate:true,width:3,freeWidth:3,queueTicks:0,defenseTicks:0};
const gap: Passage = {...main,id:"w",gate:false,width:1,freeWidth:1};
const horse: Entrant = {id:1,regiment:"c",role:"cavalry",width:1,waitSince:0,
  routes:[{passage:"g",travelTicks:0,chargeReady:true},{passage:"w",travelTicks:0}]};
const sword: Entrant = {...horse,id:2,regiment:"s",role:"sword"};
const archer: Entrant = {...horse,id:3,regiment:"a",role:"archer"};
const narrow = {...main,width:1,freeWidth:1};
const both = (a:Entrant,b:Entrant) => new PassageRouter().plan(0,true,new Set(),[narrow],[b,a]);
assert.equal(both(sword,horse).get(1)?.action,"enter");
assert.equal(both(sword,horse).get(2)?.action,"wait");
assert.equal(both(sword,{...horse,routes:[{passage:"g",travelTicks:5}]}).get(2)?.action,"enter");
assert.equal(both(horse,{...sword,inside:"g"}).get(2)?.action,"continue");
assert.equal(both(horse,{...sword,climbing:true}).get(2)?.action,"finishClimb");
assert.equal(both(horse,{...archer,shooting:true}).get(3)?.action,"shoot");
assert.equal(both(horse,archer).get(3)?.action,"retask");
assert.equal(both({...horse,routes:[{passage:"g",travelTicks:0}]},sword).get(1)?.charge,false);
assert.equal(both({...horse,exited:"g"},sword).get(1)?.action,"spread");
const wedge=formationOffsets([1,2,3,4,5],3,1,true);
assert.deepEqual([...wedge.values()].map(p=>p.lateral),[0,-1,0,1,0]);
assert([...formationOffsets([1,2,3],1,1,true).values()].every(p=>p.lateral===0));

// One gate, one failing section, an occupied ladder and living archers on both sides.
const front=new SiegeFront("small",100,[{id:"w",length:30},{id:"east",length:70}],
  [{id:1,kind:"cavalry",squad:1},{id:2,kind:"infantry",squad:2},{id:3,kind:"archer",squad:3}],
  [{id:"ladder",section:"w",x:0,y:0,heightInSoldiers:5}],[{...gate,maxHp:40},wall]);
front.assault.reserve(2,[{site:"ladder",travel:0,defense:0,congestion:0,crowding:0,danger:0,detour:0}]);
const alive=new Set([1,2,3]);
for(let tick=0;tick<=82;tick++) {
  const hit=front.impacts(tick,[victim]);
  if(tick<68) assert.equal(hit.damage.size,0);
  else if(tick%2===0) assert.equal(hit.damage.get(50),36);
  assert.equal(hit.newlyBroken.has("w"),tick===66);
  assert.equal(hit.newlyPassable.has("w"),tick===82);
  const r=front.orders({tick,alive,onWall:new Map(),paused:new Set(),breakthroughPossible:true,
    combatPossible:true,sites:new Map([["ladder",{builders:[{id:2,distance:1}],exitFree:true}]]),
    requests:[{id:2,routes:[{site:"ladder",danger:0,travel:0}]}],
    wall:[bow,{...bow,id:3,section:undefined,defender:false}],engines:tick>=62?[stone]:[],
    bodies:[victim],clear,passages:[tick<66?main:{...main,blocked:true},gap],entrants:[sword,horse,archer]});
  assert.equal(r.routes.get(3)?.action,"shoot");
  if(tick===62) assert.equal(r.routes.get(1)?.action,"stage");
  if(tick===64) {
    assert.equal(r.gate.reason,"destroyed");
    assert.equal(r.routes.get(1)?.charge,true);
    assert(!r.routes.has(2));
  }
  if(tick===66) {
    assert.equal(r.dropAtBreach.get(2),"w");
    assert.equal(r.wall.get(101)?.action,"evacuate");
    assert(!front.assault.status("ladder"));
  }
  if(tick>=66 && tick<82) assert.equal(r.routes.get(1)?.action,"stage");
  if(tick===82) {
    assert.equal(r.routes.get(1)?.passage,"w");
    assert.equal(r.routes.get(1)?.action,"enter");
    assert.equal(r.routes.get(2)?.action,"wait");
  }
}
const mixed = [sword,horse,{...sword,id:10,role:"shield" as const}];
for (const input of [mixed,[...mixed].reverse()]) {
  const flow=new PassageRouter().plan(0,true,new Set(),[{...main,freeStart:1,freeWidth:2}],input);
  assert.equal(flow.get(1)?.offset,1.5);
  assert.equal(flow.get(10)?.offset,2.5);
  assert.equal(flow.get(2)?.action,"wait");
}
const diversion=new PassageRouter().plan(0,true,new Set(["w"]),
  [{...narrow,queueTicks:200},gap],[horse]);
assert.equal(diversion.get(1)?.passage,"w");
const line=new SiegeFront("normal",20,[{id:"w",length:10}],
  [{id:3,kind:"archer",squad:3},{id:2,kind:"infantry",squad:2}],[],[]);
line.impacts(0,[]);
const base={alive:new Set([2,3]),onWall:new Map(),paused:new Set<number>(),breakthroughPossible:true,
  combatPossible:true,sites:new Map(),requests:[],engines:[],bodies:[],clear,passages:[main]};
const contact=line.orders({...base,tick:0,entrants:[archer,sword],
  wall:[{...bow,id:3,section:undefined,defender:false,targets:[close]}]});
assert(!contact.routes.has(3));
assert.equal(contact.wall.get(3)?.action,"melee");
line.impacts(1,[]);
const committed=line.orders({...base,tick:1,entrants:[{...archer,inside:"g"}],
  wall:[{...bow,id:3,section:undefined,defender:false}]});
assert(!committed.wall.has(3));
assert.equal(committed.routes.get(3)?.action,"continue");
assert.throws(()=>line.orders({...base,tick:1,entrants:[],wall:[]}));
console.log("F.4–6 wall, artillery, damage, routing and 83-tick ladder to breach integration passed");

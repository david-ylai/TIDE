import assert from "node:assert/strict";
import { ladderBudget, type CastleSize, type SiegeSoldier } from "../src/battle-core/soldier-ai/siege-config";
import { SiegeAssault, type SiegeFrame } from "../src/battle-core/soldier-ai/siege-ladder";

assert.deepEqual([0,1,5,6,10,11,16,21,100].map(ladderBudget),[0,1,1,2,2,3,4,5,5]);
const troops: SiegeSoldier[] = Array.from({length:31},(_,id) => ({
  id, squad:id, regimentId:id<26?"a":"b", role:id===0?"officer":"soldier",
  kind:id===29?"archer":id===30?"cavalry":id%2?"spearman":"infantry"
}));
const sections = [{id:"west",length:15},{id:"east",length:85}];
const sites = Array.from({length:7},(_,i) => ({
  id:String(i),section:"west",x:i===6?1:i*2,y:0,heightInSoldiers:5
}));
const site = (n:number) => ({site:String(n),travel:0,defense:0,congestion:0,crowding:0,danger:0,detour:0});
const order = (id:number, n=0) => ({id,routes:[{site:String(n),travel:0,danger:0}]});
const builders = [0,1,2,3,26].map(id=>({id,distance:id}));
const all = new Set(troops.map(u=>u.id));
function frame(tick:number): SiegeFrame {
  return {tick,alive:all,onWall:new Map(),paused:new Set(),collapsed:new Set(),defended:new Set(),
    sites:new Map([["0",{builders,exitFree:true}]]),requests:[],gateDestroyed:false,
    passableBreach:false,combatPossible:false,breakthroughPossible:true};
}
function setup(size:CastleSize="normal", count=100) {
  const battle = new SiegeAssault(size,count,sections,troops,sites);
  assert.equal(battle.reserve("a",[{...site(1),travel:1},site(0)]),"0");
  return battle;
}
const slots = setup();
assert.equal(slots.reserve("b",[site(0),site(6)]),undefined);
for(let i=1;i<=4;i++) assert.equal(slots.reserve("a",[site(i)]),String(i));
assert.equal(slots.reserve("a",[site(5)]),undefined);
assert.equal(slots.reserve("b",[site(5)]),"5");

function build(b: SiegeAssault) {
  for(let t=0;t<30;t++) {
    const result = b.update(frame(t));
    assert.deepEqual(result.builders.get("0"),[1,2]);
    assert.equal(b.status("0")?.complete,t===29);
  }
}
const solo=setup();
for(let t=0;t<65;t++) {
  const available=t<10?[builders[1]]:t<15?[]:[builders[2]];
  solo.update({...frame(t),sites:new Map([["0",{builders:available}]])});
  assert.equal(solo.status("0")?.complete,t===64);
}
for(const [size,duration] of [["small",30],["normal",40],["large",60]] as const) {
  const b=setup(size,2);
  build(b);
  for(let t=30;t<=30+duration;t++) {
    const r=b.update({...frame(t),requests:[order(30),order(29),order(26),order(1)]});
    assert.equal(r.gate.open,t===30+duration);
    if(t===30) assert.deepEqual([...r.assignments.keys()],[1]);
    if(r.gate.open) assert.equal(r.landed.get(1),"west");
  }
}
const line=setup();
build(line);
const requests=[6,5,4,3,2,1].map(id=>order(id));
for(let t=30;t<=80;t++) {
  line.update({...frame(t),requests,sites:new Map()});
  assert.equal(line.status("0")?.climbing.length,Math.min(4,1+Math.floor((t-30)/8)));
}
assert.deepEqual(line.status("0")?.queue,[5,6]);
const survivors=new Set(all);
survivors.delete(2);
line.update({...frame(81),alive:survivors,requests,sites:new Map()});
assert.deepEqual(line.status("0")?.climbing.map(r=>r.id),[1,3,4]);
const fall=line.update({...frame(82),alive:survivors,requests,collapsed:new Set(["west"])});
assert.deepEqual([...fall.dropAtBreach.keys()],[1,3,4]);
assert(!line.status("0") && !fall.gate.releaseCavalry && !fall.assignments.size);
assert.equal(line.reserve("b",[site(0)]),undefined);

const shared=setup();
build(shared);
const claimed=new Map([[20,"west"],[21,"west"],[22,"west"],[30,"east"]]);
for(let t=30;t<=51;t++) {
  const r=shared.update({...frame(t),onWall:claimed,requests:[order(26),{...order(29),shooting:t===50}]});
  assert.equal(r.gate.landed,3);
  assert.equal(r.gate.controlled.has("west"),t>=50);
  assert.equal(r.assignments.has(29),t===51);
  assert(!r.assignments.has(26));
}
const others=new Set([26,27,28,29,30]);
shared.update({...frame(52),alive:others,requests:[order(26)],paused:new Set([29])});
assert.equal(shared.status("0")?.climbing[0].fraction,0);
assert.deepEqual(shared.status("0")?.queue,[26]);
for(let t=53;t<=60;t++) shared.update({...frame(t),alive:others,requests:[order(26)]});
assert.deepEqual(shared.status("0")?.climbing.map(r=>r.id),[29,26]);

const choice=setup();
choice.reserve("a",[site(1)]);
for(let t=0;t<30;t++) choice.update({...frame(t),sites:new Map([
  ["0",{builders}],["1",{builders:[{id:4,distance:1},{id:5,distance:2}]}]
])});
choice.update({...frame(30),requests});
const routes=[{site:"0",travel:0,danger:100},{site:"1",travel:0,danger:0}];
const switched=choice.update({...frame(31),requests:requests.map(({id})=>({id,routes}))});
assert.deepEqual(choice.status("0")?.queue,[2,3]);
assert.equal(switched.assignments.get(4),"1");
assert.deepEqual(choice.status("1")?.climbing.map(r=>r.id),[4]);
assert.throws(()=>choice.update(frame(31)));

for(const time of [5,18,24]) {
  const b=setup();
  for(let t=0;t<time;t++) b.update(frame(t));
  b.update({...frame(time),gateDestroyed:true,sites:new Map([["0",{gateCost:5,builders}]])});
  assert.equal(!!b.status("0"),time===24);
}
const traffic=setup();
build(traffic);
const far={id:1,routes:[{site:"0",travel:15,danger:0}]};
traffic.update({...frame(30),requests:[far,order(2)]});
assert.equal(traffic.status("0")?.climbing[0].id,2);
for (let t=31;t<=111;t++) {
  const r=traffic.update({...frame(t),requests:[order(1)],sites:new Map(),breakthroughPossible:false});
  assert.equal(r.gate.sortie,t===111);
}
const release=traffic.update({...frame(112),requests:[order(1)]});
assert.equal(release.landed.get(2),"west");
assert.equal(traffic.status("0")?.climbing[0].id,1);
const half=setup();
half.update(frame(0));
half.update({...frame(1),alive:others});
assert(!half.status("0"));

const parallel=setup();
for(let i=1;i<5;i++) parallel.reserve("a",[site(i)]);
const frames = new Map(sites.slice(0,5).map((s,i)=>[s.id,{
  builders:[{id:i*2,distance:0},{id:i*2+1,distance:0}],exitFree:true
}]));
for(let t=0;t<30;t++) {
  const r=parallel.update({...frame(t),sites:frames});
  assert.equal(new Set([...r.builders.values()].flat()).size,10);
}
for(let i=0;i<5;i++) assert(parallel.status(String(i))?.complete);
console.log("09.01-F.1–F.3 budgets, spacing, builders, boarding, control, release, collapse and rerouting passed");

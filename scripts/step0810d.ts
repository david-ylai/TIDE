import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { step0810CTrial, step0810DTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { Envelopment, FrontRank } from "../src/battle-core/soldier-ai/soldier-ai";
import { depthLimit, dispatchLimit, laneFits, minWidth, openings, overlap, sector, wingScore }
  from "../src/battle-core/soldier-ai/opening-geometry";
import type { LineOrder } from "../src/battle-core/contact-line";
import type { Soldier } from "../src/battle-core/domain";

const battle=(configuration=trial)=>new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration});
assert.equal(trial.version,"v43-soldiers-9-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>sandboxConfiguration(trial.version,step0810CTrial.rulesVersion));
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,frontRank:undefined}}}));
assert.deepEqual([.6,.8,1.2,1.8,2.2].map(r=>dispatchLimit(20,r,1)),[3,6,11,15,19]);
assert.equal(dispatchLimit(20,1.2,0),0);
assert(dispatchLimit(20,1.2,.5)<dispatchLimit(20,1.2,.75));
assert(wingScore(.5,1,.2,.1,1)>wingScore(1,.1,.9,.8,0));
const f={x:0,y:-1};
assert.deepEqual([0,1,2,3,4].map(i=>sector({x:Math.sin(i*Math.PI/4),y:Math.cos(i*Math.PI/4)},
  {x:0,y:0},f)),[0,1,2,3,4]);
const lane={entry:{x:0,y:0},exit:{x:0,y:40},radius:5};
assert(overlap(lane,{entry:{x:-20,y:20},exit:{x:20,y:20},radius:3}));
assert(overlap(lane,{entry:{x:10,y:0},exit:{x:10,y:40},radius:6}));
assert(!overlap(lane,{entry:{x:11,y:0},exit:{x:11,y:40},radius:6}));

function fixture(sign=1,x=450) {
  const b=battle(), planner=new Envelopment(),rank=new FrontRank();
  const [a,c,u]=b.store.units, [l,r,block]=b.store.units.filter(v=>v.team!==a.team);
  const y=510,d=u.stats.radius*2;
  const set=(v:Soldier,dx:number,dy:number)=>{
    const p={x:x+dx*d,y:y+dy*d*sign};
    Object.assign(v,p,{prevX:p.x,prevY:p.y});
  };
  set(l,-1.6,0);set(r,1.6,0);set(a,-1.6,1.5);set(c,1.6,1.5);set(u,0,2.5);
  u.meleeStyle="sword";
  const living=[a,c,u],foes=[l,r];
  const id=a.squad,axis={x:0,y:-sign},orders=new Map<number,LineOrder>();
  const group={squad:b.squads[id],living,x,y,left:x-2*d,right:x+2*d,top:y-3*d,bottom:y+3*d};
  const ready=new Set([a.id,c.id]);
  function step(tick:number,pinned=false) {
    b.index.rebuild([...living,...foes]);
    orders.clear();
    for(const v of living) orders.set(v.id,ready.has(v.id)?
      {role:"rank",row:1,stage:"engage",point:v,lineSquad:id}:
      {role:"reserve",row:2,stage:"engage",point:v,lineSquad:id,reason:"blocked"});
    planner.update([group],new Map(),new Map([[id,axis]]),ready,orders,rank,b.terrain,b.index,tick,1,pinned?[{...group,squad:b.squads[l.squad],living:foes}]:[]);
    return planner.inspect().find(o=>o.id===u.id);
  }
  function start() {
    for(let t=1;t<=3;t++) assert(!step(t));
    const o=step(4);
    assert.equal(o?.kind,"gap");
    assert.equal(orders.get(u.id)?.maneuver,"gap");
    return o!;
  }
  return {b,a,c,u,l,r,block,set,step,start,ready,orders,d,living,foes,planner};
}
for(const sign of [1,-1]) {
  const {u,step,start}=fixture(sign);
  const o=start();
  Object.assign(u,o.entry,{moving:true});
  assert.equal(step(5)?.phase,"inside");
  Object.assign(u,o.exit);
  assert.equal(step(6)?.phase,"exit");
}
{
  const {u,l,r,block,d,set}=fixture();
  const g=openings([l,r],f,d)[0];
  const entry={x:450,y:510+d},exit={x:450,y:510-d};
  assert(laneFits(u,g,450,entry,exit,50));
  l.prevX-=d;
  assert(!laneFits(u,openings([l,r],f,d)[0],450,entry,exit,50));
  set(block,0,-1);
  assert(openings([l,r,block],f,d).every(o=>o.right-o.left<minWidth(u)));
  for(const [kind,meleeStyle,chargeArmed,scale,depth] of [
    ["infantry","sword",false,1.15,3],["infantry","shield",false,1.35,1],
    ["spearman","pike",false,1.3,1.5],["cavalry",undefined,false,1.4,4],
    ["cavalry",undefined,true,1.6,4]] as const) {
    Object.assign(u,{kind,meleeStyle,chargeSpent:false,chargeArmed});
    assert.equal(minWidth(u),d*scale);
    assert.equal(depthLimit(u,false),d*depth);
    assert(depthLimit(u,true)>depthLimit(u,false));
  }
}
for(const phase of ["before","entry","middle","defense","death"]) {
  const {start,step,orders,u,l,r,set,ready}=fixture();
  const o=start();
  if(phase==="entry") set(u,0,.7);
  if(phase==="middle") set(u,0,-.35);
  if(phase==="defense") ready.add(u.id);
  else if(phase==="death") (o.target===l.id?l:r).hp=0;
  else {set(l,-.85,0);set(r,.85,0);}
  const result=step(5);
  assert.equal(result?.phase,phase==="entry"?"withdraw":phase==="middle"||phase==="defense"?"engage":"cancel");
  if(phase!=="entry") assert(!orders.get(u.id)?.maneuver);
}
for(const kind of ["archer","cavalry","spearman"] as const) {
  const {u,step}=fixture();
  Object.assign(u,{kind,chargeSpent:false,preparingPike:kind==="spearman"});
  for(let t=1;t<=8;t++) assert(!step(t));
}
{
  const {u,step,ready}=fixture();
  ready.add(u.id);
  for(let t=1;t<=8;t++) assert(!step(t));
}
const a=battle(),b=battle();
let activity=0;
while(a.acceptsCommands && a.tick<1200) {
  a.step();
  const rows=a.describeManeuvers()!;
  activity+=rows.length;
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  for(const r of rows) {
    const u=a.store.require(r.id);
    assert(a.terrain.isFree(r.entry,u.stats.radius) && a.terrain.isFree(r.exit,u.stats.radius));
    assert(u.kind!=="archer");
  }
  b.step();
}
assert(a.result && activity>0 && !a.fault && !b.fault);
assert.deepEqual(a.store.units,b.store.units);
console.log({ticks:a.tick,activity});

// No interior gap: an unobstructed shoulder wins. A congested or off-map
// shoulder cannot displace an occupant, even when the other path is blocked.
for(const sign of [-1,1]) {
  const {l,r,u,a,c,set,step,block,living}=fixture();
  set(l,-.65,0);set(r,.65,0);
  set(a,-.65,1.5);set(c,.65,1.5);
  set(u,sign*2.25,2.7);
  const o=step(6);
  assert.equal(o?.kind,"flank");
  assert.equal(o?.wing,sign);
  set(block,sign*2.25,1);
  block.team=u.team;
  block.attackAt=1;
  living.push(block);
  assert.equal(step(7)?.phase,"cancel");
}
{
  const {l,r,u,a,c,set,step}=fixture(1,32);
  set(l,-.65,0);set(r,.65,0);set(a,-.65,1.5);set(c,.65,1.5);
  set(u,2.4,2.7);
  assert.equal(step(6)?.wing,1);
}
// The smallest opening and the trajectory must both fit, including
// lateral drift of an otherwise constant-width gap.
{
  const {u,l,r,d}=fixture();
  const g=openings([l,r],f,d)[0], entry={x:450,y:510+d},exit={x:450,y:510-d};
  for(const delta of [-.01,0,.01]) {
    const half=(minWidth(u)+delta)/2;
    assert.equal(laneFits(u,{...g,left:450-half,right:450+half},450,entry,exit,50),delta>=0);
  }
  assert(!laneFits(u,{...g,leftSpeed:100,rightSpeed:100},450,entry,exit,50));
}

// Independent squads competing for a one-body passage. The sword precedes
// the shield regardless of the input order. A wide lane accepts both.
for(const width of [1.6,2.5]) for(const reverse of [false,true]) {
  const {b,u,a,c,l,r,set,planner}=fixture();
  const v=b.store.units.find(w=>w.team===u.team && w.squad!==u.squad)!;
  Object.assign(v,{stats:u.stats,kind:"infantry",meleeStyle:"shield",chargeSpent:true});
  c.squad=v.squad;
  set(l,-width,0);set(r,width,0);set(a,-width,1.5);set(c,width,1.5);
  set(u,-.85,2.5);set(v,.85,2.5);
  const groups=[[a,u],[c,v]].map(living=>({squad:b.squads[living[0].squad],living,
    x:450,y:510,left:410,right:490,top:470,bottom:550}));
  if(reverse) groups.reverse();
  const rank=new FrontRank(), ready=new Set([a.id,c.id]);
  b.index.rebuild([l,r,u,v,a,c]);
  for(let t=1;t<=5;t++) {
    const orders=new Map<number,LineOrder>();
    for(const w of [a,c,u,v]) orders.set(w.id,ready.has(w.id)?
      {lineSquad:w.squad,point:w,row:1,role:"rank",stage:"engage"}:
      {lineSquad:w.squad,point:w,row:2,role:"reserve",stage:"engage",reason:"blocked"});
    planner.update(groups,new Map(),new Map([[a.squad,f],[c.squad,f]]),ready,orders,rank,b.terrain,b.index,t,1);
  }
  const active=planner.inspect().filter(r=>r.kind==="gap" && r.phase==="approach");
  assert.equal(active[0]?.id,u.id);
  assert.equal(active.length,width===1.6?1:2);
  if(active.length===2) assert(!overlap(active[0],active[1]));
}
{
  const {a,c,step,set}=fixture();
  set(a,-1.6,1); set(c,1.6,1);
  for(let t=1;t<=10;t++) assert(!step(t,true));
}
{
  // A knockback requires the longer observation window; a casualty opens
  // a legal corridor immediately without needing to wait for the next scan.
  const {l,step}=fixture();
  l.control={untilTick:6,immuneUntilTick:10};
  for(let t=1;t<=4;t++) assert(!step(t));
}
{
  const {foes,block,set,step}=fixture();
  set(block,0,0);foes.push(block);
  assert(!step(1));
  block.hp=0;
  assert.equal(step(2)?.kind,"gap");
}

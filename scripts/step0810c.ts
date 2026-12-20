import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { step0810BTrial, step0810CTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { boundedFront, FrontRank, reserveCount } from "../src/battle-core/soldier-ai/front-rank";
import type { LineOrder } from "../src/battle-core/contact-line";
import type { Soldier } from "../src/battle-core/domain";
import { createCollision } from "../src/battle-core/collision";

const battle=()=>new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration:trial});
assert.equal(trial.version,"v43-soldiers-8-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>sandboxConfiguration(trial.version,step0810BTrial.rulesVersion));
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,arbitration:undefined}}}));
assert.deepEqual([reserveCount(8,14,10,0),reserveCount(8,10,10,0),reserveCount(8,7,10,0),
  reserveCount(8,10,10,2),reserveCount(8,10,1,0)],[2,4,6,8,0]);
const f={x:0,y:-1};
function fixture() {
  const b=battle(), plan=new FrontRank();
  const [lead,rear,spare,other]=b.store.units;
  const home=lead.squad;
  const enemies=b.store.units.filter(v=>v.team!==lead.team).slice(0,3);
  const size=lead.stats.radius*2;
  for(const [i,e] of enemies.entries()) Object.assign(e,{x:450+size*(i-1),y:510-1.55*size});
  Object.assign(lead,{x:450,y:510});
  Object.assign(rear,{x:450,y:510+size*2});
  Object.assign(spare,{x:450+size*2,y:510+size*2});
  Object.assign(other,{x:450+size*2,y:510});
  const friends=[lead,rear,spare,other];
  const orders=new Map<number,LineOrder>();
  function step(tick:number,active:Soldier[]=[lead],lethal?:Set<number>) {
    const live=friends.filter(v=>v.hp>0);
    b.index.rebuild([...live,...enemies]);
    orders.clear();
    for(const v of live) orders.set(v.id,{role:active.includes(v)?"rank":"reserve",row:active.includes(v)?1:2,
      stage:"engage",point:{x:v.x,y:v.y},lineSquad:v.squad});
    const groups=[...new Set(live.map(v=>v.squad))].map(id=>({squad:b.squads[id],
      living:live.filter(v=>v.squad===id),x:450,y:510,left:410,right:490,top:500,bottom:550}));
    plan.update(groups,new Map(),new Map(groups.map(p=>[p.squad.id,f])),
      new Set(active.filter(v=>v.hp>0).map(v=>v.id)),orders,b.terrain,b.index,tick,1,lethal);
    return plan.inspect();
  }
  return {b,plan,lead,rear,spare,other,home,step,orders,size,friends};
}
{
  const {lead,rear,step,orders,size}=fixture();
  const start={x:lead.x,y:lead.y};
  const goal=boundedFront(lead,start,{x:800,y:0},f,-510);
  assert.equal(goal.x,450+size*.75);
  assert.equal(goal.y,510-size);
  lead.hp=lead.stats.hp*.4;
  assert.equal(step(1).length,0);
  lead.hp=lead.stats.hp*.39;
  assert.equal(step(2)[0].state,"watch");
  assert.equal(orders.get(rear.id)?.role,"reserve");
  lead.hp=lead.stats.hp*.19;
  assert.equal(step(3)[0].state,"approach");
  assert.equal(orders.get(rear.id)?.row,2);
  lead.hp=0;
  const move=step(4)[0];
  assert.equal(move.state,"assigned");
  assert.equal(move.backup,rear.id);
  assert.deepEqual(orders.get(rear.id)?.point,start);
  assert.equal(rear.y,510+size*2);
  Object.assign(rear,start);
  assert.equal(step(5,[rear])[0].state,"arrived");
}
{
  const {lead,rear,spare,step,orders}=fixture();
  rear.attackAt=3;
  spare.preparingPike=true;
  assert.equal(step(1,[lead],new Set([lead.id]))[0].state,"blocked");
  assert.notEqual(orders.get(rear.id)?.role,"fill");
  assert.notEqual(orders.get(spare.id)?.role,"fill");
  rear.attackAt=-1;
  assert.equal(step(2,[lead],new Set([lead.id]))[0].state,"approach");
}
{
  const {lead,rear,other,spare,step}=fixture();
  step(1,[lead,other]);
  lead.hp=other.hp=0;
  const rows=step(2,[]);
  assert.equal(rows.length,2);
  assert.deepEqual(new Set(rows.map(r=>r.backup)),new Set([rear.id,spare.id]));
}
{
  const {lead,step,size}=fixture();
  step(1);
  lead.y+=.5*size;
  assert.equal(step(2,[]).length,0);
  lead.y+=size;
  for(let t=3;t<7;t++) assert(!step(t,[]).some(r=>r.state==="assigned"));
  assert(!step(7,[]).some(r=>r.state==="approach"));
}
{
  const {b,lead,rear,plan,step,size}=fixture();
  step(1);
  const others=b.store.units.filter(v=>v!==lead && v!==rear);
  for(const v of others) v.hp=0;
  rear.y=lead.y+size*trial.rules.balance.softCollision-.3;
  rear.moving=true;
  const old=lead.y;
  createCollision(trial.rules).resolveCollisions(b.store,b.index,b.terrain,1,{
    stable:true,activeFronts:true,inspect:()=>[],shouldMove:()=>true,update:()=>{},
    protectedFront:id=>plan.protected(id),get:id=>id===rear.id?
      {point:lead,lineSquad:lead.squad,row:1,role:"fill"}:undefined,
  });
  assert.equal(lead.y,old);
  assert(rear.y-old>=size*trial.rules.balance.softCollision-1e-6);
}
const a=battle(),b=battle();
let assigned=0,watch=0;
while(a.acceptsCommands && a.tick<1200) {
  a.step();
  const records=a.describeFrontRank()!;
  const ids=records.filter(r=>r.backup!==undefined && r.state!=="arrived").map(r=>r.backup);
  assert.equal(new Set(ids).size,ids.length);
  assigned+=records.filter(r=>r.state==="assigned").length;
  watch+=records.filter(r=>r.state==="watch" || r.state==="approach").length;
  b.step();
}
assert(a.result && !a.fault && !b.fault && watch>0);
assert.deepEqual(a.store.units,b.store.units);
console.log({ticks:a.tick,assigned,watch});

// A healthy neighbour keeps its own reserve, lending only the surplus soldier.
for(const secure of [true,false]) {
  const {b,lead,other,spare,rear,size,step,friends,home}=fixture();
  const donor=home+1;
  for(const v of [other,spare,rear]) v.squad=donor;
  rear.meleeStyle="sword";
  const survivor=b.store.units[4];
  Object.assign(survivor,{x:450-size*3,y:510,attackAt:4});
  friends.push(survivor);
  step(1,[lead,other]);
  lead.hp=0;
  if(!secure) other.hp=other.stats.hp*.15;
  const r=step(2,[other]).find(r=>r.owner===lead.id)!;
  assert.equal(r.cross,secure);
  if(secure) assert.equal(r.backup,rear.id);
  assert.equal(rear.squad,donor);
}
// Neither cavalry nor archers take an ordinary infantry vacancy.
{
  const {lead,rear,spare,other,step}=fixture();
  rear.kind="cavalry";
  spare.kind="archer";
  other.kind="spearman";
  other.meleeStyle="pike";
  other.brace={heading:0,readyAt:0};
  step(1);
  lead.hp=0;
  assert.equal(step(2,[])[0].state,"vacant");
}

// Ranged windups and a scheduled volley have not yet launched. Neither a
// crowd of attackers nor an unlaunched projectile proves a lethal hit.
{
  const {b,lead}=fixture();
  const enemies=b.store.units.filter(u=>u.team!==lead.team);
  for(const u of enemies) Object.assign(u,{attackAt:1,attackTarget:lead.id,x:lead.x,y:lead.y-12});
  b.index.rebuild(b.store.units);
  const shooter=enemies.find(u=>u.kind==="archer")!;
  b.combat.impacts.push({id:0,source:shooter.id,target:lead.id,at:2,created:0,launchAt:1,
    originX:shooter.x,originY:shooter.y,damage:99999,radius:0,kind:"arrow",team:shooter.team,
    sessionId:b.sessionId,createdTick:0,dueTick:40,x:lead.x,y:lead.y});
  assert(!b.combat.frontThreats(.5)?.has(lead.id));
  b.combat.impacts[0].launched=true;
  assert(b.combat.frontThreats(1.1)?.has(lead.id));
}

// Role precedence is evaluated after legality. With half the line lost a
// farther shield can replace a shield ahead of a nearer sword or pike.
{
  const {lead,other,rear,spare,step,size}=fixture();
  rear.meleeStyle="sword";
  Object.assign(spare,{x:450+size*2,y:510+size*2});
  step(1,[lead,other]);
  lead.hp=0;
  assert.equal(step(2,[other]).find(r=>r.owner===lead.id)?.backup,spare.id);
  spare.attackAt=2;
  assert.equal(step(3,[other]).find(r=>r.owner===lead.id)?.backup,rear.id);
}
// Displacement bounds rotate with the contact normal and use each body's diameter.
for(const [kind,meleeStyle,side,ahead,back] of [
  ["infantry","shield",.75,1,.5],["infantry","sword",2,2,1],
  ["spearman","pike",1,1,1],["cavalry",undefined,3,3,1.5],
] as const) {
  const {lead,size}=fixture();
  Object.assign(lead,{kind,meleeStyle});
  const right={x:1,y:0};
  assert.deepEqual(boundedFront(lead,lead,{x:900,y:900},right,450),
    {x:450+ahead*size,y:510+side*size});
  assert.equal(boundedFront(lead,lead,{x:0,y:510},right,450).x,450-back*size);
}

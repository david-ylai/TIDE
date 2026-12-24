import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step089Trial, step088Trial } from "../src/idlearmy/data/v43-tactics";
import { createTiming } from "../src/battle-core/timing";
import { createSquadTactics } from "../src/battle-core/squad-tactics";
import { Relief } from "../src/battle-core/soldier-ai/soldier-ai";

// Two legal targets and an intentionally concentrated initial order.
function range(configuration=step089Trial) {
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration,
    armies:[prototypeArmy("blue",[["archer",15,490,765]]),prototypeArmy("red",[["shield",15,490,392]])]});
  const bows=b.store.units.filter(u=>u.team===0).slice(0,8);
  const [a,v]=b.store.units.filter(u=>u.team===1);
  Object.assign(a,{x:450,y:410,hp:1});
  Object.assign(v,{x:495,y:410});
  for(const [i,u] of bows.entries()) Object.assign(u,{x:420+i*11,y:515,target:a.id,heading:0,cooldown:0});
  b.index.rebuild([...bows,a,v]);
  b.index.prepareTargetClaims(b.store.units);
  return {b,bows,a,v};
}
function volley(configuration=step089Trial) {
  const {b,bows,a,v}=range(configuration);
  b.combat.tick(.05,1);
  const shots=(id:number)=>bows.filter(u=>u.attackAt>=0 && u.attackTarget===id).length;
  return [shots(a.id),shots(v.id)];
}
assert.deepEqual(volley(step088Trial),[8,0]);
assert.deepEqual(volley(),[1,7]);
{
  // Already launched. Even if the shooter dies the arrow remains active.
  const {b,bows,a,v}=range();
  const [one,two]=bows;
  for(const u of bows.slice(1))u.cooldown=10;
  b.combat.tick(.05,1);
  let tick=1;
  while(!b.combat.impacts.length && tick<15) {
    tick++;b.combat.tick(tick/20,tick);
  }
  assert(b.combat.impacts.some(i=>i.target===a.id));
  b.store.hurt(one,one.hp,tick/20);
  two.cooldown=0;
  tick++; b.combat.tick(tick/20,tick);
  assert.equal(two.attackTarget,v.id);
  while(a.hp>0 && tick<35) {tick++; b.combat.tick(tick/20,tick);}
  assert.equal(a.hp,0);
}
{
  // No legal alternative. Losing the shooter before release frees its reservation.
  const {b,bows,a,v}=range();
  v.y=40;
  b.index.rebuild([...bows,a,v]);
  b.combat.tick(.05,1);
  assert.equal(bows.filter(u=>u.attackAt>=0).length,1);
  b.store.hurt(bows[0],bows[0].hp,.05);
  b.combat.tick(.1,2);
  assert.equal(bows.filter(u=>u.attackAt>=0).length,1);
  assert.equal(bows[1].attackTarget,a.id);
}
function chase(configuration=step089Trial) {
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration,
    armies:[prototypeArmy("blue",[["shield",15,480,700]]),prototypeArmy("red",[["shield",15,480,350]])]});
  const soldiers=b.store.units.filter(u=>u.team===0);
  const [last,...remove]=b.store.units.filter(u=>u.team===1);
  for(const u of remove)b.store.hurt(u,u.hp,0);
  last.control={untilTick:1000,immuneUntilTick:0};
  for(let i=0;i<6;i++)b.step();
  const reserved=b.regimentalFormation.commands.get(soldiers[0].regimentId!)?.chaseReserve;
  const lead=soldiers.filter(u=>!reserved?.has(u.id));
  if(configuration===step089Trial) {
    assert.equal(lead.length,4);
    assert(soldiers.filter(u=>u.moving).length<=4);
    for(const u of lead)b.store.hurt(u,u.hp,b.time);
    b.step();
    assert(soldiers.some(u=>u.hp>0 && u.moving));
  }
  while(b.acceptsCommands && b.tick<600)b.step();
  assert(!b.fault && b.result?.reason==="elimination" && last.hp===0);
  return lead.length;
}
console.log("last chase",chase(step088Trial),chase());

function split(configuration=step089Trial,spread=false) {
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration,
    armies:[prototypeArmy("blue",[["shield",15,350,700],["shield",15,450,700],["shield",15,550,700]]),
      prototypeArmy("red",[["shield",15,450,390],["shield",15,650,390]])]});
  const friends=b.squads.filter(s=>s.team===0),[small,other]=b.squads.filter(s=>s.team===1);
  for(const id of small.members.slice(2))b.store.hurt(b.store.require(id),10000,0);
  if(spread)b.store.require(small.members[0]).x-=190;
  b.index.rebuild(b.store.units);
  const commands=b.regimentalFormation.commands;
  const orders=friends.map(s=>commands.get(s.regimentId!)!);
  for(const c of orders)c.targetSquad=small.id;
  const rules=configuration.rules;
  const positions=createSquadTactics(rules,createTiming(rules)).locateSquads(b.squads,b.store);
  new Relief(rules).update(positions,commands,b.terrain,.05,b.index);
  return orders.filter(c=>c.reliefTarget===other.id).length;
}
assert.equal(split(step088Trial),1);
assert.equal(split(),2);
assert.equal(split(step089Trial,true),1);
{
  // Four standing melee commitments lower priority, but a lone foe stays legal.
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration:step089Trial,
    armies:[prototypeArmy("blue",[["shield",15,480,700]]),prototypeArmy("red",[["shield",15,480,350]])]});
  const [u,...others]=b.store.units.filter(v=>v.team===0);
  const [a,v]=b.store.units.filter(v=>v.team===1);
  Object.assign(a,{x:444,y:489}); Object.assign(v,{x:456,y:489});
  Object.assign(u,{x:450,y:500,heading:0,target:a.id,cooldown:0});
  for(const ally of others.slice(0,4))Object.assign(ally,{x:441,y:500,attackAt:1,attackTarget:a.id});
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  assert.equal(u.attackTarget,v.id);
}
console.log("Volley, cancellation, handoff, compact and separated survivors, melee distribution passed.");

import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { tacticalReviewScenario } from "../src/idlearmy/data/v43-tactics-review";
import type { Soldier } from "../src/battle-core/domain";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { b1ReviewScenario } from "../src/idlearmy/data/v43-b1-review";
import { v43B1Trial, v43TacticsTrial } from "../src/idlearmy/data/v43-tactics";
import { tacticalReviewScenes } from "../src/idlearmy/data/v43-tactics-review";
import { snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { segmentDistance } from "../src/battle-core/contact-space";
import { canonicalBattleData } from "../src/idlearmy/battle/reproduction";
import { makeBattle } from "./fixtures/idlearmy-movement";
const moduleName="node:crypto";
type Hash={update(data:string):Hash;digest(format:"hex"):string};
const {createHash}=await import(moduleName) as {createHash(kind:"sha256"):Hash};

const gap=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const mean=(units:readonly Soldier[])=>units.reduce((p,u)=>({x:p.x+u.x/units.length,y:p.y+u.y/units.length}),{x:0,y:0});

it("B.1 diagnoses the earliest command divergence and rider 144's actual progress",()=>{
  const a=new ScenarioBattle(tacticalReviewScenario("T1",false));
  const b=new ScenarioBattle(tacticalReviewScenario("T1"));
  let divergence:object|undefined;
  const initial:object[]=[],trace:object[]=[];
  for(let tick=1;tick<=240&&a.battle.acceptsCommands&&b.battle.acceptsCommands;tick++) {
    a.advance();b.advance();
    if(!divergence)for(const u of a.battle.store.units) {
      const v=b.battle.store.require(u.id);
      if(gap(u,v)>1e-6||u.target!==v.target){divergence={tick,id:u.id,kind:u.kind,formation:u.regimentId,
        a:{x:u.x,y:u.y,target:u.target},b:{x:v.x,y:v.y,target:v.target}};break}
    }
    for(const [label,session] of [["A",a],["B",b]] as const) {
      const battle=session.battle;
      if(tick===1)initial.push({label,commands:[...battle.regimentalFormation.commands].map(([id,c])=>({id,
        target:c.targetSquad,destination:c.destination,waiting:c.waiting,reason:c.tactic?.reason,
        candidates:c.tactic?.candidates.map(p=>({target:p.target,score:p.score,claims:p.claims}))}))});
      if(![20,40,60,80,120,160,200,240].includes(tick))continue;
      const u=battle.store.require(144),c=battle.regimentalFormation.commands.get(u.regimentId!)!;
      const targets=battle.store.units.filter(v=>v.hp>0&&v.squad===c.targetSquad);
      const closest=battle.store.units.filter(v=>v.hp>0&&v.team!==u.team).sort((v,w)=>gap(u,v)-gap(u,w))[0];
      const bows=battle.store.units.filter(v=>v.hp>0&&v.team===0&&v.kind==="archer");
      trace.push({label,tick,id:u.id,x:u.x,y:u.y,hp:u.hp,walk:u.walkDistance,spent:u.chargeSpent,
        target:u.target,destination:c.destination,targetSquad:c.targetSquad,route:c.flankManeuver?.phase,
        nearest:closest&&{id:closest.id,kind:closest.kind,gap:gap(u,closest)},
        targetGap:targets.length?gap(u,mean(targets)):null,blueBows:bows.length?mean(bows):null,
        legalForward:closest?battle.terrain.canMove(u,{x:u.x+(closest.x-u.x)*.1,y:u.y+(closest.y-u.y)*.1},u.stats.radius):false});
    }
  }
  expect(a.battle.events.diagnostics.failures+b.battle.events.diagnostics.failures).toBe(0);
  expect(divergence).toBeDefined();console.info("B1-DIAG",JSON.stringify({divergence,initial,trace}));
  a.dispose();b.dispose();
},20000);

function measure(scene:BattleScenario) {
  const session=new ScenarioBattle(scene),b=session.battle;
  const state=createHash("sha256"),events=createHash("sha256"),decisions=createHash("sha256");
  const ids=new Set<number>(),commonIds=new Set<number>(),redIds=new Set<number>(),commonRed=new Set<number>();
  let firstRed:number|undefined,firstContact:number|undefined,hits=0,commonHits=0,redAliveSeconds=0,cavalryAliveSeconds=0,redHits=0;
  let pikeSupport=0;
  const firstByFormation:Record<string,number>={};
  let ineffective144=0,previousGap=Infinity,previousWalk=0,last144Hit=-1,illegal=0;
  const rows:object[]=[];
  b.events.subscribe(e=>{
    events.update(canonicalBattleData(Object.fromEntries(Object.entries(e).filter(([key])=>key!=="sessionId"&&key!=="eventId"))));
    if(e.type!=="attackHit"||e.amount<=0||e.sourceId===null)return;
    const u=b.store.require(e.sourceId);ids.add(u.id);if(e.tick<=200)commonIds.add(u.id);
    firstByFormation[u.regimentId!]??=e.tick;
    if(u.kind==="spearman"&&u.team===0&&e.targetId!==null) {
      const v=b.store.require(e.targetId);
      if(b.store.units.some(f=>f.hp>0&&f.team===u.team&&f.meleeStyle==="shield"&&f.regimentId!==u.regimentId&&
        (f.x-u.x)*(v.x-u.x)+(f.y-u.y)*(v.y-u.y)>0&&
        segmentDistance(u,v,f)<f.stats.radius))pikeSupport++;
    }
    if(u.kind==="cavalry"){hits++;if(e.tick<=200)commonHits++;if(u.team===1){redHits++;firstRed??=e.tick;redIds.add(u.id);if(e.tick<=200)commonRed.add(u.id)}}
    if(u.id===144)last144Hit=e.tick;
  });
  while(b.acceptsCommands) {
    session.advance();
    for(const u of b.store.units)if(u.hp>0&&!b.terrain.isFree(u,u.stats.radius))illegal++;
    const riders=b.store.units.filter(u=>u.kind==="cavalry"&&u.team===1&&u.hp>0);
    redAliveSeconds+=riders.length/b.hz;
    cavalryAliveSeconds+=b.store.units.filter(u=>u.kind==="cavalry"&&u.hp>0).length/b.hz;
    if(firstContact===undefined&&riders.some(u=>b.index.nearby(u.x,u.y,b.terrain.attackRange(u)+10,0).some(v=>
      v.hp>0&&gap(u,v)<=b.terrain.attackRange(u)+v.stats.radius&&b.terrain.canAttack(u,v,false))))firstContact=b.tick;
    const u=b.store.get(144);
    if(u&&u.hp>0&&b.tick<=200&&b.tick%20===0) {
      const foes=b.store.units.filter(v=>v.hp>0&&v.team!==u.team),d=Math.min(...foes.map(v=>gap(u,v)));
      const walk=u.walkDistance??0;
      if(previousGap<Infinity&&walk-previousWalk>=u.stats.radius*2&&d>=previousGap-u.stats.radius&&last144Hit<=b.tick-20)ineffective144+=20;
      const c=b.regimentalFormation.commands.get(u.regimentId!)!;
      const target=b.store.units.filter(v=>v.hp>0&&v.squad===c.targetSquad);
      rows.push({tick:b.tick,x:u.x,y:u.y,gap:d,walk,hit:last144Hit,targetSquad:c.targetSquad,
        targetGap:target.length?gap(u,mean(target)):null});previousGap=d;previousWalk=walk;
    }
    state.update(canonicalBattleData({tick:b.tick,units:b.store.units.map(u=>[
      u.id,u.hp,u.x,u.y,u.heading,u.target,u.attackAt,u.attackTarget,u.attackStarted,u.cooldown,u.stats,
      u.chargeSpent,u.movementIntent,u.regimentId,u.formationId,u.role,u.control,
    ]),result:b.result}));
    decisions.update(canonicalBattleData([...b.regimentalFormation.commands]));
  }
  expect(b.events.diagnostics.failures).toBe(0);expect(illegal).toBe(0);
  const result={tick:b.tick,outcome:b.result,firstRed,firstContact,hits,commonHits,participants:ids.size,
    commonParticipants:commonIds.size,redParticipants:redIds.size,commonRed:commonRed.size,
    redAliveSeconds,cavalryAliveSeconds,redHits,ineffective144,pikeSupport,firstByFormation,rows,
    state:state.digest("hex"),events:events.digest("hex"),decisions:decisions.digest("hex")};session.dispose();return result;
}

it("B.1 restores early contact, actual participation and useful progress without changing stats",()=>{
  const a=measure(tacticalReviewScenario("T1",false)),b=measure(tacticalReviewScenario("T1")),c=measure(b1ReviewScenario("T1"));
  console.info("B1-COMPARISON",JSON.stringify({a,b,c}));
  expect(c.firstRed).toBeLessThanOrEqual(a.firstRed!+17);
  expect(c.firstContact).toBeLessThanOrEqual(a.firstContact!+17);
  expect(c.commonRed).toBeGreaterThanOrEqual(a.commonRed);
  expect(c.ineffective144).toBeLessThan(b.ineffective144);
  expect(c.participants).toBeGreaterThanOrEqual(b.participants);
},30000);

it.each(tacticalReviewScenes)("B.1 $id preserves inputs and checks real engagement through natural settlement",({id})=>{
  const old=b1ReviewScenario(id,false),current=b1ReviewScenario(id);
  expect(current.armies).toEqual(old.armies);expect(current.scene).toEqual(old.scene);expect(current.seed).toBe(old.seed);
  expect(v43B1Trial.rules).toEqual(v43TacticsTrial.rules);
  const before=measure(old),after=measure(current);
  expect(after.outcome).not.toBeNull();expect(after.tick).toBeLessThanOrEqual(2400);
  if(id==="T2") {
    expect(after.firstByFormation['idlearmy-1']).toBeLessThanOrEqual(before.firstByFormation['idlearmy-1']+20);
    expect(after.firstByFormation['idlearmy-2']).toBeLessThanOrEqual(before.firstByFormation['idlearmy-2']+20);
    expect(after.commonParticipants).toBeGreaterThanOrEqual(before.commonParticipants);
  }
  if(id==="T3")expect(after.pikeSupport).toBeGreaterThanOrEqual(before.pikeSupport);
  if(id!=="T1") {
    expect(after.state).toBe(before.state);
    expect(after.events).toBe(before.events);
  }
  console.info("B1-GRID",id,JSON.stringify({before,after}));
},30000);

it("B.1 keeps the prior rules opt-out and rejects malformed bearing flags",()=>{
  expect(v43TacticsTrial.tactics?.deploymentBearing).toBeUndefined();
  expect(v43B1Trial.tactics?.mountedNeighbourBearing).toBe(true);
  const bad=JSON.parse(JSON.stringify(v43B1Trial));bad.tactics.mountedNeighbourBearing=1;
  expect(()=>snapshotBattleConfiguration(bad)).toThrow();
});

it("B.1 reproduces the complete T1 physical state, decisions and logical events",()=>{
  const a=measure(b1ReviewScenario("T1")),b=measure(b1ReviewScenario("T1"));
  expect(a).toEqual(b);console.info("B1-REPLAY",a.state,a.events,a.decisions);
},30000);

it("B.1 deployment causality restores the neighbouring front without altering the cavalry route",()=>{
  const old=new ScenarioBattle(b1ReviewScenario("T1",false)),fixed=new ScenarioBattle(b1ReviewScenario("T1"));
  old.advance();fixed.advance();
  expect(old.battle.regimentalFormation.commands.get("idlearmy-5")!.targetSquad).toBe(1);
  expect(fixed.battle.regimentalFormation.commands.get("idlearmy-5")!.targetSquad).toBe(0);
  for(let tick=1;tick<=40;tick++) {
    const a=old.battle.store.require(144),b=fixed.battle.store.require(144);
    expect([b.x,b.y,b.stats,b.chargeSpent]).toEqual([a.x,a.y,a.stats,a.chargeSpent]);
    const ca=old.battle.regimentalFormation.commands.get(a.regimentId!)!,cb=fixed.battle.regimentalFormation.commands.get(b.regimentId!)!;
    expect(cb.targetSquad).toBe(ca.targetSquad);expect(cb.destination).toEqual(ca.destination);
    if(tick<40){old.advance();fixed.advance()}
  }
  old.dispose();fixed.dispose();
});

it("B.1 distant cavalry cannot rotate a separate formation's deployment intent",()=>{
  const blue=[{kind:"swordsman" as const,x:350,y:640},{kind:"cavalry" as const,x:850,y:850}];
  const red=[{kind:"swordsman" as const,x:410,y:350},{kind:"shield" as const,x:530,y:350}];
  const a=makeBattle(blue,red,{configuration:v43TacticsTrial}),b=makeBattle(blue,red,{configuration:v43B1Trial});
  a.step();b.step();
  expect(b.regimentalFormation.commands.get("idlearmy-0")!.tactic!.candidates)
    .toEqual(a.regimentalFormation.commands.get("idlearmy-0")!.tactic!.candidates);
});

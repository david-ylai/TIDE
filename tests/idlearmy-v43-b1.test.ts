import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { tacticalReviewScenario } from "../src/idlearmy/data/v43-tactics-review";
import type { Soldier } from "../src/battle-core/domain";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { b1ReviewScenario } from "../src/idlearmy/data/v43-b1-review";
import { v43B1Trial, v43TacticsTrial } from "../src/idlearmy/data/v43-tactics";
import { tacticalReviewScenes } from "../src/idlearmy/data/v43-tactics-review";
import { snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";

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
  const ids=new Set<number>(),commonIds=new Set<number>(),redIds=new Set<number>(),commonRed=new Set<number>();
  let firstRed:number|undefined,firstContact:number|undefined,hits=0,commonHits=0,redAliveSeconds=0;
  let pikeSupport=0;
  const firstByFormation:Record<string,number>={};
  let ineffective144=0,previousGap=Infinity,previousWalk=0,last144Hit=-1,illegal=0;
  const rows:object[]=[];
  b.events.subscribe(e=>{
    if(e.type!=="attackHit"||e.amount<=0||e.sourceId===null)return;
    const u=b.store.require(e.sourceId);ids.add(u.id);if(e.tick<=200)commonIds.add(u.id);
    firstByFormation[u.regimentId!]??=e.tick;
    if(u.kind==="spearman"&&u.team===0&&e.targetId!==null) {
      const v=b.store.require(e.targetId);
      if(b.store.units.some(f=>f.hp>0&&f.team===u.team&&f.meleeStyle==="shield"&&f.regimentId!==u.regimentId&&
        (f.x-u.x)*(v.x-u.x)+(f.y-u.y)*(v.y-u.y)>0&&
        Math.abs((v.x-u.x)*(u.y-f.y)-(u.x-f.x)*(v.y-u.y))/(gap(u,v)||1)<f.stats.radius))pikeSupport++;
    }
    if(u.kind==="cavalry"){hits++;if(e.tick<=200)commonHits++;if(u.team===1){firstRed??=e.tick;redIds.add(u.id);if(e.tick<=200)commonRed.add(u.id)}}
    if(u.id===144)last144Hit=e.tick;
  });
  while(b.acceptsCommands) {
    session.advance();
    for(const u of b.store.units)if(u.hp>0&&!b.terrain.isFree(u,u.stats.radius))illegal++;
    const riders=b.store.units.filter(u=>u.kind==="cavalry"&&u.team===1&&u.hp>0);
    redAliveSeconds+=riders.length/b.hz;
    if(firstContact===undefined&&riders.some(u=>b.index.nearby(u.x,u.y,b.terrain.attackRange(u)+10,0).some(v=>
      gap(u,v)<=b.terrain.attackRange(u)+v.stats.radius&&b.terrain.canAttack(u,v,false))))firstContact=b.tick;
    const u=b.store.get(144);
    if(u&&u.hp>0&&b.tick<=200&&b.tick%20===0) {
      const foes=b.store.units.filter(v=>v.hp>0&&v.team!==u.team),d=Math.min(...foes.map(v=>gap(u,v)));
      const walk=u.walkDistance??0;
      if(previousGap<Infinity&&walk-previousWalk>=u.stats.radius*2&&d>=previousGap-u.stats.radius&&last144Hit<=b.tick-20)ineffective144+=20;
      rows.push({tick:b.tick,x:u.x,y:u.y,gap:d,walk,hit:last144Hit});previousGap=d;previousWalk=walk;
    }
  }
  expect(b.events.diagnostics.failures).toBe(0);expect(illegal).toBe(0);
  const result={tick:b.tick,outcome:b.result,firstRed,firstContact,hits,commonHits,participants:ids.size,
    commonParticipants:commonIds.size,redParticipants:redIds.size,commonRed:commonRed.size,
    redAliveSeconds,ineffective144,pikeSupport,firstByFormation,rows};session.dispose();return result;
}

it("B.1 experiment 1 restores early contact, actual participation and useful progress without changing stats",()=>{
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
  console.info("B1-GRID",id,JSON.stringify({before,after}));
},30000);

it("B.1 keeps the prior rules opt-out and rejects malformed bearing flags",()=>{
  expect(v43TacticsTrial.tactics?.deploymentBearing).toBeUndefined();
  expect(v43B1Trial.tactics?.deploymentBearing).toBe(true);
  const bad=JSON.parse(JSON.stringify(v43B1Trial));bad.tactics.deploymentBearing=1;
  expect(()=>snapshotBattleConfiguration(bad)).toThrow();
});

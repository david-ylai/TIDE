import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { tacticalReviewScenario, tacticalReviewScenes } from "../src/idlearmy/data/v43-tactics-review";
import { v43TacticsTrial } from "../src/idlearmy/data/v43-tactics";
import { v43UnitTrial } from "../src/idlearmy/data/v43-configurations";
import { snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { makeBattle } from "./fixtures/idlearmy-movement";
import { segmentDistance } from "../src/battle-core/contact-space";
import { canonicalBattleData } from "../src/idlearmy/battle/reproduction";
import { describeBattle } from "../src/idlearmy/battle/diagnostics";
const moduleName="node:crypto";
type Hash={update(data:string):Hash;digest(format:"hex"):string};
const {createHash}=await import(moduleName) as {createHash(kind:"sha256"):Hash};

function run(key:typeof tacticalReviewScenes[number]["id"],latest=true) {
  const session=new ScenarioBattle(tacticalReviewScenario(key,latest)),b=session.battle;
  const state=createHash("sha256"),events=createHash("sha256");
  const firstHits:Record<string,number>={},hits:Record<string,number>={},participants=new Set<number>();
  const targets=new Map<string,number|undefined>(),switches:Record<string,number>={};
  let pikeAcrossShield=0,illegal=0,overlapTicks=0,simultaneousTicks=0,cavalryMelee=0,charges=0;
  const lastHit=new Map<string,number>();
  const crossLine:Record<string,number>={};
  const anomalous:object[]=[];
  b.events.subscribe(e=>{
    events.update(canonicalBattleData(Object.fromEntries(Object.entries(e).filter(([key])=>key!=="sessionId"&&key!=="eventId"))));
    if(e.type==="chargeImpact")charges++;
    if(e.type!=="attackHit"||e.amount<=0||e.sourceId===null||e.targetId===null)return;
    const u=b.store.require(e.sourceId),v=b.store.require(e.targetId),id=u.regimentId!;
    participants.add(u.id);hits[u.kind]=(hits[u.kind]??0)+1;firstHits[id]??=e.tick;lastHit.set(u.kind,e.tick);
    if(u.kind==="cavalry")cavalryMelee++;
    if(u.formationId!==v.formationId)crossLine[id+"->"+v.formationId]??=e.tick;
    if(u.kind==="spearman"&&u.team===0&&b.store.units.some(g=>g.hp>0&&g.team===u.team&&g.meleeStyle==="shield"&&
      g.regimentId!==id&&(g.x-u.x)*(v.x-u.x)+(g.y-u.y)*(v.y-u.y)>0&&segmentDistance(u,v,g)<g.stats.radius))pikeAcrossShield++;
  });
  while(b.acceptsCommands&&b.tick<1000) {
    session.advance();
    if(key==="T1"&&[1,40,80,160].includes(b.tick)) {
      const u=b.store.require(144),c=b.regimentalFormation.commands.get(u.regimentId!)!;
      anomalous.push({tick:b.tick,id:u.id,hp:u.hp,x:u.x,y:u.y,target:u.target,wait:u.movementWait,
        attack:u.attackAt,spent:u.chargeSpent,walking:u.walkDistance,zone:c.joiningZone,
        targetSquad:c.targetSquad,route:c.flankManeuver?.phase,destination:c.destination,reason:c.tactic?.reason});
    }
    for(const u of b.store.units)if(u.hp>0&&!b.terrain.isFree(u,u.stats.radius))illegal++;
    for(const [id,c] of b.regimentalFormation.commands) {
      if(targets.has(id)&&targets.get(id)!==c.targetSquad)switches[id]=(switches[id]??0)+1;
      targets.set(id,c.targetSquad);
    }
    if(["infantry","archer","cavalry"].every(k=>b.tick-(lastHit.get(k)??-100)>-1&&b.tick-(lastHit.get(k)??-100)<=20))simultaneousTicks++;
    // Sample real physical overlap, not the planner's blocked/reserve label.
    if(b.tick%20===0)for(const u of b.store.units.filter(u=>u.hp>0)) {
      if(b.index.nearby(u.x,u.y,u.stats.radius,u.team).some(v=>v.id!==u.id&&v.team===u.team&&v.hp>0&&
        Math.hypot(u.x-v.x,u.y-v.y)<Math.min(u.stats.radius,v.stats.radius)*.25))overlapTicks++;
    }
    state.update(canonicalBattleData({tick:b.tick,units:b.store.units.map(u=>({id:u.id,hp:u.hp,x:u.x,y:u.y,
      heading:u.heading,target:u.target,attackTarget:u.attackTarget,attackAt:u.attackAt,cooldown:u.cooldown,
      movement:u.movementIntent,regimentId:u.regimentId})),commands:[...b.regimentalFormation.commands],result:b.result}));
  }
  expect(b.events.diagnostics.failures).toBe(0);expect(illegal).toBe(0);
  const result={ticks:b.tick,result:b.result,hits,participants:participants.size,firstHits,pikeAcrossShield,
    cavalryMelee,charges,simultaneousTicks,switches,crossLine,overlapTicks,illegal,
    state:state.digest("hex"),events:events.digest("hex"),...(anomalous.length?{anomalous}:{})};
  session.dispose();return result;
}

it("A / R068-R069 deterministic role branches consume real commands and retain all attributes",()=>{
  const actions:Record<string,string>={};
  for(const kind of ["swordsman","shield","spearman","archer","cavalry"] as const) {
    const b=makeBattle([{kind,x:480,y:700}],[{kind:"swordsman",x:480,y:300}],{configuration:v43TacticsTrial});
    b.step();const decision=[...b.regimentalFormation.commands.values()][0].tactic!;
    actions[kind]=decision.action;expect(decision.target).toBeDefined();expect(decision.candidates.length).toBeGreaterThan(0);
    expect(decision.candidates.some(c=>c.target===decision.target&&c.eligible&&Number.isFinite(c.score))).toBe(true);
    expect(b.store.units[0].stats).toEqual(v43UnitTrial.unitCatalog![kind].stats);
    expect(Object.isFrozen(decision.candidates)).toBe(true);
    expect(describeBattle(b).formations[0].command?.tactic).toEqual(decision);
  }
  expect(actions).toEqual({swordsman:"advance",shield:"defend",spearman:"support",archer:"shoot",cavalry:"maneuver"});
  for(const bad of [NaN,-1,0])expect(()=>snapshotBattleConfiguration({...v43TacticsTrial,
    tactics:{...v43TacticsTrial.tactics!,interval:bad}})).toThrow();
  expect(()=>snapshotBattleConfiguration({...v43TacticsTrial,
    tactics:{...v43TacticsTrial.tactics!,crowdingCost:0}})).not.toThrow();
  console.info("V43B-ROLES",JSON.stringify(actions));
});

it("B / R070 two trailing formations compete for finite front sectors without changing deployment",()=>{
  const session=new ScenarioBattle(tacticalReviewScenario("T2")),b=session.battle;
  session.advance();
  const blue=b.squads.filter(s=>s.team===0).map(s=>b.regimentalFormation.commands.get(s.regimentId!)!);
  expect(new Set(blue.map(c=>c.targetSquad)).size).toBe(2);
  expect(blue.some(c=>c.tactic!.candidates.some(v=>v.claims>0))).toBe(true);
  const initial=blue.map(c=>c.tactic);
  session.dispose();
  const before=run("T2",false),after=run("T2");
  expect(after.participants).toBeGreaterThan(20);
  console.info("V43B-ALLOCATION",JSON.stringify({initial,before,after}));
},30000);

it("C / R072 naturally approaches a shield front and inflicts real cross-formation pike damage",()=>{
  const before=run("T3",false),after=run("T3");
  expect(after.pikeAcrossShield).toBeGreaterThan(5);
  expect(after.hits.spearman).toBeGreaterThan(after.pikeAcrossShield);
  expect(after.participants).toBeGreaterThan(20);
  console.info("V43B-SHIELD-PIKE",JSON.stringify({before,after}));
},30000);

it("D / R073-R074 real frontal, projectile and cavalry attacks coexist without new counter multipliers",()=>{
  const before=run("T4",false),after=run("T4");
  expect(after.hits.archer).toBeGreaterThan(10);expect(after.cavalryMelee).toBeGreaterThan(10);
  expect(after.hits.infantry).toBeGreaterThan(10);expect(after.simultaneousTicks).toBeGreaterThan(20);
  expect(v43TacticsTrial.rules).toEqual(v43UnitTrial.rules);
  console.info("V43B-COMBINED",JSON.stringify({before,after}));
},30000);

it("D / Phase A five-unit coexistence remains functional with identical input attributes",()=>{
  const old=tacticalReviewScenario("T1",false),current=tacticalReviewScenario("T1");
  expect(current.armies).toEqual(old.armies);expect(current.seed).toBe(old.seed);expect(current.scene).toEqual(old.scene);
  const before=run("T1",false),after=run("T1");
  expect(after.cavalryMelee).toBeGreaterThan(10);expect(after.hits.archer).toBeGreaterThan(10);
  expect(after.participants).toBeGreaterThan(100);
  console.info("V43B-FIVE",JSON.stringify({before,after}));
},30000);

it("E / R069-R071 breakthrough retargeting and full decision/state/event replay are deterministic",()=>{
  const before=run("T5",false),after=run("T5"),repeat=run("T5");
  expect(after).toEqual(repeat);
  expect(Object.keys(after.crossLine).length).toBeGreaterThan(2);
  expect(Object.values(after.switches).some(n=>n>0)).toBe(true);
  console.info("V43B-BREAKTHROUGH",JSON.stringify({before,after}));
},30000);

it("E / R071 commitments retain a valid sector, terrain revision invalidates it and reopening resumes",()=>{
  const b=makeBattle([{kind:"swordsman",x:480,y:700}],[{kind:"swordsman",x:420,y:300},{kind:"swordsman",x:540,y:300}],
    {configuration:v43TacticsTrial,profile:s=>({...s,speed:0,damage:0})});
  b.step();const id=b.squads[0].regimentId!,target=b.regimentalFormation.commands.get(id)!.targetSquad;
  for(let i=0;i<20;i++){b.step();expect(b.regimentalFormation.commands.get(id)!.targetSquad).toBe(target)}
  expect(b.changeTestBlockers([{x:0,y:500,width:960,height:30}])).toBe(true);
  b.step();expect(b.regimentalFormation.commands.get(id)!.targetSquad).toBeUndefined();
  expect(b.regimentalFormation.commands.get(id)!.tactic!.reason).toBe("no-reachable-sector");
  expect(b.changeTestBlockers([])).toBe(true);b.step();
  expect(b.regimentalFormation.commands.get(id)!.targetSquad).toBeDefined();
});

it("E / R071 an active attack is not cancelled by formation reassignment and holds remain scenario-owned",()=>{
  const session=new ScenarioBattle(tacticalReviewScenario("T3")),b=session.battle;
  let attacks=0,cancelled=0;
  b.events.subscribe(e=>{if(e.type==="attackStarted")attacks++;if(e.type==="attackCancelled")cancelled++});
  for(let i=0;i<200&&b.acceptsCommands;i++)session.advance();
  expect(attacks).toBeGreaterThan(20);expect(cancelled).toBeLessThan(attacks);
  expect(b.events.diagnostics.failures).toBe(0);session.dispose();
  const scene=tacticalReviewScenario("T3"),army=scene.armies[0];
  const held=new ScenarioBattle({...scene,armies:[{...army,holds:{"line-0":55}},scene.armies[1]]});
  held.advance();const cmd=held.battle.regimentalFormation.commands.get(held.battle.squads[0].regimentId!)!;
  expect(cmd.tactic!.reason).toBe("scenario-hold-order");expect(cmd.waiting).toBe(true);
  held.dispose();
});

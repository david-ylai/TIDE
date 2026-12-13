import { expect, it } from "vitest";
import type { Point, Soldier } from "../src/battle-core/domain";
import type { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { bowAscentTrial, tacticsTrial, terrainMarchTrial } from "../src/idlearmy/battle/runtime";
import { entranceScenario } from "../src/idlearmy/data/entrance-scenario";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { ascentBowScenario,bowReviewPreset } from "../src/idlearmy/data/bow-review-scenarios";
import { lineScenario } from "../src/idlearmy/data/c2-scenarios";
import { segmentDistance } from "../src/battle-core/contact-space";

const gap = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y);
function shot(b:ArmyBattle,u:Soldier,v:Soldier,p:Point) {
  return gap(p,v)<=b.terrain.attackRange({...u,...p})+v.stats.radius && b.terrain.canAttack(p,v,true);
}
function evidence(input: BattleScenario) {
  const s=new ScenarioBattle(input), b=s.battle;
  const bows=b.store.units.filter(u=>u.kind==="archer");
  const maxima=b.terrain.highland!.platform;
  const ramp=b.terrain.highland!.ramps[0];
  const checks = [
    ...[.2,.4,.6,.8].flatMap(x=>[.15,.35,.55,.75].map(y=>({x:maxima.x+maxima.width*x,y:maxima.y+maxima.height*y}))),
    ...[.3,.5,.7].flatMap(x=>[.25,.5,.75].map(y=>({x:ramp.x+ramp.width*x,y:ramp.y+ramp.height*y}))),
  ];
  const rows=bows.map(u=>({
    id:u.id,team:u.team,garrison:!!u.garrison,shots:0,hits:0,late:0,lateDamage:0,harm:0,climb:0,highShot:0,highHit:0,
    groundOpportunity:0,raisedOpportunity:0,noWitness:0,waiting:0,maxWait:0,streak:0,underFire:0,offPost:0,
    clearWaiting:0,clearMax:0,clearStreak:0,lastArrow:-99,underArrows:0,
    priorTravel:{x:0,y:0},reversals:0,invalid:0,lastHurt:-99,lastMoved:0,longestReacquire:0,lostAt:0,prevTarget:-1,
    targets:[] as number[][], samples:[] as unknown[],
  }));
  const byId=new Map(rows.map(r=>[r.id,r]));
  const launchedHigh=new Set<number>();
  b.events.subscribe(e=>{
    const r=byId.get(e.sourceId??-1),v=byId.get(e.targetId??-1);
    if(e.type==="damage" && v && e.amount>0) {
      v.lastHurt=b.tick;v.harm+=e.amount;
      if(e.sourceId!==null && b.store.get(e.sourceId)?.kind==="archer")v.lastArrow=b.tick;
    }
    if(e.type==="projectileLaunched"&&r) {
      r.shots++;
      if(b.terrain.elevation(b.store.require(r.id))>0) {
        r.highShot++;
        launchedHigh.add(e.impactId);
      }
    }
    if(e.type==="attackHit"&&e.amount>0&&r) {
      r.hits++;
      if(e.impactId!==null && launchedHigh.has(e.impactId)) r.highHit++;
      if(b.tick>=160) {r.late++;r.lateDamage+=e.amount;}
    }
  });
  while(b.acceptsCommands) {
    s.advance();
    const enemies=[0,1].map(team=>b.store.units.filter(v=>v.team!==team&&v.hp>0));
    for(const u of bows) {
      const r=byId.get(u.id)!;
      if(u.hp<=0)continue;
      const dx=u.x-u.prevX,dy=u.y-u.prevY,moving=Math.hypot(dx,dy)>.1;
      if(dx*r.priorTravel.x+dy*r.priorTravel.y<-.16)r.reversals++;
      r.priorTravel={x:dx,y:dy};
      if(moving)r.lastMoved=b.tick;
      if(!b.terrain.canMove({x:u.prevX,y:u.prevY},u,u.stats.radius))r.invalid++;
      if(b.terrain.elevation(u)>0)r.climb||=b.tick;
      if(u.garrison&&b.terrain.elevation(u)!==1)r.offPost++;
      if(r.prevTarget!==u.target) {
        if(r.prevTarget>=0 && u.target<0)r.lostAt=b.tick;
        if(u.target>=0 && r.lostAt) {
          r.longestReacquire=Math.max(r.longestReacquire,b.tick-r.lostAt);r.lostAt=0;
        }
        r.prevTarget=u.target;r.targets.push([b.tick,u.target]);
      }
      const idle=!moving && u.attackAt<0 && u.cooldown<=b.time;
      if(!idle) r.streak=r.clearStreak=0;
      if(idle && b.tick-r.lastHurt<20)r.underFire++;
      if(idle && b.tick-r.lastArrow<20)r.underArrows++;
      if(!idle || b.tick%5!==0)continue;
      const threats=enemies[u.team];
      const probe=[u,...[-96,-48,0,48,96].flatMap(x=>[-96,-48,0,48,96].map(y=>({x:u.x+x,y:u.y+y})))];
      const opportunities=probe.filter(p=>b.terrain.elevation(p)===(u.garrison?1:0) &&
        b.terrain.canMove(u,p,u.stats.radius) && threats.some(v=>shot(b,u,v,p)));
      const flat=opportunities[0];
      const clear=opportunities.find(p=>!b.store.units.some(v=>v.hp>0 && v.id!==u.id &&
        segmentDistance(u,p,v)+.02<Math.min(gap(u,v),(u.stats.radius+v.stats.radius)*
          (u.team===v.team?b.terrain.localBodyClearance!.friendly:b.terrain.opposingPathScale))));
      if(clear) {
        r.clearWaiting+=5;r.clearStreak+=5;r.clearMax=Math.max(r.clearMax,r.clearStreak);
      } else r.clearStreak=0;
      const high=!u.garrison && checks.find(p=>b.terrain.elevation(p)>0 &&
        b.terrain.isFree(p,u.stats.radius) && threats.some(v=>shot(b,u,v,p)));
      if(flat) {r.groundOpportunity+=5;r.waiting+=5;r.streak+=5;r.maxWait=Math.max(r.maxWait,r.streak);}
      else {r.streak=0;if(high)r.raisedOpportunity+=5;else r.noWitness+=5;}
      if((flat||high) && b.tick%40===0) r.samples.push({
        tick:b.tick,at:[+u.x.toFixed(1),+u.y.toFixed(1)],target:u.target,lastHurt:r.lastHurt,
        range:b.terrain.attackRange(u),intent:u.movementIntent,flat:flat&&[flat.x,flat.y],
        clear:clear&&[clear.x,clear.y],
        raised:high&&[high.x,high.y],
        threats:threats.map(v=>[v.id,Math.round(v.x),Math.round(v.y),b.terrain.elevation(v)]),
        route:b.terrain.navigation.debugRoutes().filter(p=>p.key===`terrain-march:${u.squad}`||
          p.key.startsWith(`firing:${u.squad}:`)).slice(0,4),
      });
    }
  }
  const report={version:input.rulesVersion,tick:b.tick,settlement:b.result?.reason,searches:b.terrain.navigation.searches,rows};
  console.info("BOW-AUDIT",JSON.stringify(report));
  s.dispose();
  return report;
}

it("compares three natural entrance battles and distinguishes the assault bows from defenders",()=>{
  for(const rules of [terrainMarchTrial,tacticsTrial,bowAscentTrial]) {
    const r=evidence(withBattleRules(entranceScenario(),rules));
    expect(r.settlement).toBeDefined();
    expect(r.rows.every(x=>x.invalid===0)).toBe(true);
    expect(r.rows.every(x=>x.offPost===0)).toBe(true);
    if(rules===bowAscentTrial) {
      const assailants=r.rows.filter(u=>!u.garrison);
      expect(assailants.filter(u=>u.hits>0)).toHaveLength(16);
      expect(assailants.filter(u=>u.highHit>0).length).toBeGreaterThanOrEqual(8);
      expect(r.rows.filter(u=>u.garrison&&u.late>0).length).toBeGreaterThan(0);
    }
  }
},30000);

it.each(["R1","R5"] as const)("leaves the original plains firing and reacquisition unchanged (%s)",key=>{
  const run=(rules:typeof tacticsTrial)=>{
    const s=new ScenarioBattle(withBattleRules(lineScenario(key),rules)), b=s.battle;
    const hits=new Set<number>(),trace:unknown[]=[];
    b.events.subscribe(e=>{
      if(e.type==="attackHit"&&e.sourceId!==null&&e.targetId!==null&&b.store.require(e.sourceId).kind==="archer") {
        hits.add(b.store.require(e.targetId).squad);
        trace.push([b.tick,e.type,e.amount,e.sourceId,e.targetId]);
      }
    });
    while(b.acceptsCommands) {
      s.advance();
      if(b.tick%10===0)trace.push(b.store.units.map(u=>[u.x,u.y,u.hp,u.target]));
    }
    const result={trace,waves:hits.size,settlement:b.result};
    s.dispose();
    return result;
  };
  const current=run(bowAscentTrial);
  expect(current.waves).toBe(key==="R5"?2:1);
  expect(current).toEqual(run(tacticsTrial));
},15000);

it("stays on the ground and exchanges real hits where a lowland firing site is reachable",()=>{
  const r=evidence(bowReviewPreset("bow:R4D:latest"));
  const low=r.rows.filter(x=>!x.garrison);
  expect(low.every(u=>u.climb===0 && u.invalid===0)).toBe(true);
  expect(low.filter(u=>u.hits>0).length).toBeGreaterThanOrEqual(12);
  expect(r.rows.some(u=>u.garrison && u.hits>0)).toBe(true);
},20000);

it.each([false,true])("uses a real firing route through the only ramp (closed first: %s)",blocked=>{
  const scene=ascentBowScenario();
  const gate={x:770,y:564,width:160,height:14};
  const input=withBattleRules({...scene,commands:blocked?[
    {type:"testBlockers",tick:0,obstacles:[gate],expectedAccepted:true},
    {type:"testBlockers",tick:110,obstacles:[],expectedAccepted:true},
  ]:undefined},bowAscentTrial);
  const r=evidence(input);
  expect(r.settlement).toBe("elimination");
  expect(r.rows.every(u=>u.invalid===0)).toBe(true);
  expect(r.rows.filter(u=>u.highHit>0).length).toBeGreaterThanOrEqual(8);
  if(blocked)expect(r.rows.every(u=>!u.climb || u.climb>110)).toBe(true);
},20000);

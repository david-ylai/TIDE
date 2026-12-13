import { it,expect } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { cavalryScenario, wideCavalryScenario, type CavalryCase } from "../src/idlearmy/data/c3-scenarios";
import { motion, sample, over } from "./fixtures/arms-motion";
import { bowAscentTrial, impactLineTrial, mountedMeleeTrial, mountedRejoin, wedgeTrial } from "../src/idlearmy/battle/runtime";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";

function trace(key:CavalryCase,outer=false,rules=impactLineTrial,wide=false){
  const input=withBattleRules(wide?wideCavalryScenario():cavalryScenario(key,outer),rules);
  const s=new ScenarioBattle(input),b=s.battle;
  const riders=b.store.units.filter(u=>u.kind==="cavalry");
  const traces=new Map(riders.map(u=>[u.id,{...motion(u),team:u.team,rear:u.slotY*(u.team===0?1:-1)>0,
    ready:0,blocked:0,impact:0,spent:0,attack:0,hits:[] as number[],postMove:0,postFight:0,
    death:0, queue:0, queueIdle:0, file:0, fileIdle:0,fileStreak:0,fileMax:0,
    run:0, reason:"", path:[] as unknown[], starts:[] as number[],
    postDistance:0, orbit:0, orbitRun:0, orbitMax:0, orbitSamples:[] as [number,number,number][] }]));
  const roles=new Set<string>(),seen=new Set<string>();
  let firstBow=0,repeats=0,raid=0,penetrations=0;
  let narrowNose=0,sideHits=0;
  let firstImpact=0;
  const approach: number[][]=[];
  const sideRiders=new Set<number>();
  b.events.subscribe(e=>{
    const t=traces.get(e.sourceId??-1),v=traces.get(e.targetId??-1);
    if(v&&e.type==="chargeBlocked")v.blocked=b.tick;
    if(v&&e.type==="death")v.death=b.tick;
    if(e.sourceId!==null&&e.type==="attackHit"&&e.amount>0){
      const u=b.store.require(e.sourceId);
      roles.add(u.team+":"+(u.meleeStyle??u.kind));
      if(t&&u.team===0&&b.store.get(e.targetId!)?.kind==="archer")firstBow||=b.tick;
      const k=[u.id,e.attackId,e.targetId].join(":");
      if(seen.has(k))repeats++;
      seen.add(k);
    }
    if(!t)return;
    if(e.type==="chargeReady")t.ready||=b.tick;
    if(e.type==="chargeImpact"){if(t.impact||t.blocked||t.hits.length)repeats++;t.impact=b.tick;firstImpact||=b.tick;}
    if(e.type==="attackStarted")t.starts.push(b.tick);
    if(e.type==="damage"&&e.observation&&!e.observation.charge&&e.amount>0){
      t.attack||=t.starts.at(-1)??0;
      t.hits.push(b.tick);
      const source=b.store.require(e.sourceId!),target=b.store.require(e.targetId!);
      if(Math.abs(source.x-target.x)>Math.abs(source.y-target.y)) {sideRiders.add(source.id);sideHits++;}
    }
  });
  while(b.tick<900&&b.acceptsCommands){
    s.advance();
    const plans=b.tick%10===0 ? new Map(b.describeContactLine()?.map(p=>[p.id,p])) : undefined;
    if(key==="K1"&&b.tick<70) {
      const live=riders.filter(u=>u.hp>0), lead=Math.min(...live.map(u=>u.y));
      const nose=live.filter(u=>u.y<lead+9), back=live.filter(u=>u.y>=lead+12);
      const width=(us:typeof live)=>us.length?Math.max(...us.map(u=>u.x))-Math.min(...us.map(u=>u.x)):0;
      if(nose.length<=2 && nose.some(u=>u.leader) && back.length>=8 && width(back)-width(nose)>18) narrowNose++;
    }
    if(wide && b.tick%4===0 && b.tick<120) {
      const living=riders.filter(u=>u.hp>0);
      if(living.length)approach.push([b.tick,Math.round(Math.max(...living.map(u=>u.x))-Math.min(...living.map(u=>u.x))),
        Math.round(Math.max(...living.map(u=>u.y))-Math.min(...living.map(u=>u.y)))]);
    }
    for(const u of riders){
      const t=traces.get(u.id)!;
      if(u.hp<=0)continue;
      sample(b,u,t);
      if(u.chargeDistance>0)t.run||=b.tick;
      const permit=b.terrain.passages?.goals.get(u.id);
      if(permit?.phase==="queue") {
        t.queue++;
        if(t.idle)t.queueIdle++;
      }
      if(permit?.phase==="file"||permit?.phase==="egress") {
        t.file++;
        const dx=permit.goal.x-u.x,dy=permit.goal.y-u.y,d=Math.hypot(dx,dy);
        const p={x:u.x+dx/Math.max(1,d)*2,y:u.y+dy/Math.max(1,d)*2};
        const stepOpen=d>2 && b.terrain.canMove(u,p,u.stats.radius) && !b.store.units.some(v=>
          v.hp>0 && v.id!==u.id && Math.hypot(p.x-v.x,p.y-v.y)<
          (u.stats.radius+v.stats.radius)*(v.team===u.team ? b.terrain.localBodyClearance!.friendly : b.terrain.opposingPathScale));
        if(stepOpen&&t.idle) {
          t.fileIdle++;t.fileStreak++;t.fileMax=Math.max(t.fileMax,t.fileStreak);
        } else t.fileStreak=0;
      } else t.fileStreak=0;
      if(key==="K6" && u.y<481 && b.store.alive[1]>12 && b.store.units.some(v=>v.hp>0 &&
        v.team===1 && Math.abs(v.x-u.x)<14 && v.y>u.y+12))penetrations++;
      if(u.chargeSpent){
        if(!t.spent)t.reason=t.impact?"impact":t.blocked?"brace":t.hits.length?"ordinary":
          b.terrain.passages?.squads.has(u.squad)?"passage":"lost-runup/window";
        t.spent||=b.tick;
        if(Math.hypot(t.dx,t.dy)>.1)t.postMove++;
        if(u.attackAt>=0||u.cooldown>b.time)t.postFight++;
        const gap=Math.min(...b.store.units.filter(v=>v.team!==u.team&&v.hp>0).map(v=>Math.hypot(v.x-u.x,v.y-u.y)));
        const length=Math.hypot(t.dx,t.dy);
        t.postDistance+=length;
        t.orbitSamples.push([t.postDistance,gap,b.tick]);
        if(t.orbitSamples.length>20)t.orbitSamples.shift();
        const start=t.orbitSamples[0];
        // One second spent moving without closing to the nearest opponent,
        // outside an attack position. This is a candidate, not proof of bad pathing.
        const circling=t.orbitSamples.length===20&&t.postDistance-start[0]>u.stats.radius*4&&
          start[1]-gap<u.stats.radius*.5&&gap>b.terrain.attackRange(u)+u.stats.radius&&u.attackAt<0;
        t.orbitRun=circling?t.orbitRun+1:0;
        t.orbit+=Number(circling);
        t.orbitMax=Math.max(t.orbitMax,t.orbitRun);
      }
      if(u.recharge||u.raid?.phase==="reform")raid++;
      if(plans) {
        const order=plans.get(u.id), cmd=b.regimentalFormation.commands.get(u.regimentId!);
        t.path.push([b.tick,Math.round(u.x),Math.round(u.y),u.target,u.movementIntent,u.movementWait,
          cmd?.flankManeuver?.phase,cmd?.mountedContact?.until,cmd?.targetSquad,order?.point,order?.reason,order?.reengaging]);
      }
    }
  }
  const rows=[...traces.values()],rear=rows.filter(t=>t.rear);
  const report={key,outer,wide,tick:b.tick,firstBow,firstImpact,repeats,raid,roles:roles.size,penetrations,
    walls:rows.reduce((n,t)=>n+t.walls,0),blocked:rows.filter(t=>t.blocked).length,
    impacts:rows.filter(t=>t.impact).length,ordinary:rows.filter(t=>t.hits.length).length,
    rearImpact:rear.filter(t=>t.impact).length,
    follow:rows.filter(t=>t.impact&&t.hits.length).length,rear:rear.length,rearHits:rear.filter(t=>t.hits.length).length,
    idle:over(rows),turns:rows.reduce((n,t)=>n+t.turns,0),reversals:rows.reduce((n,t)=>n+t.reversals,0),
    narrowNose,sideHits,sideRiders:sideRiders.size,approach,
    orbit: rows.reduce((sum,t)=>sum+t.orbit,0), orbitRiders: rows.filter(t=>t.orbitMax>=10).length,
    ordinaryAfterSpend: rows.filter(t=>t.hits.some(tick=>tick>=t.spent&&t.spent>0)).length,
    maxAuthorizedClearWait:Math.max(...rows.map(t=>t.fileMax))};
  console.info("RIDERS",rules.rulesVersion,JSON.stringify(report),JSON.stringify(rows));
  s.dispose();
  return report;
}
it.each(["K1","K2","K3","K4","K5","K6","M1"] as const)("mounted transition %s",key=>{
  const a=trace(key);
  trace(key,false,wedgeTrial);
  const old=trace(key,false,mountedRejoin);
  expect(a.repeats+a.walls+a.raid+a.penetrations).toBe(0);
  expect(a.ordinary).toBeGreaterThan(0);
  expect(a.rearHits).toBeGreaterThanOrEqual(a.rear/2);
  if(key==="K1"||key==="K2")expect(a.follow).toBeGreaterThan(0);
  if(key==="K1"){
    expect(a.narrowNose).toBeGreaterThan(old.narrowNose+10);
    expect(a.sideRiders).toBeGreaterThan(1);
  }
  if(key==="K3")expect(a.firstBow).toBeGreaterThan(0);
  if(key==="K5")expect(a.blocked).toBeGreaterThan(0);
  if(key==="K6"){
    expect(a.impacts).toBe(0);
    expect(a.maxAuthorizedClearWait).toBeLessThan(20);
  }
  if(key==="M1")expect(a.roles).toBe(10);
  if(key==="K4")expect(trace(key,true).firstBow).toBeLessThan(a.firstBow);
},30000);

it.each(["K1","K2","K3","K4","K5","K6","M1"] as const)("individual melee handoff %s",key=>{
  const before=trace(key,false,bowAscentTrial);
  const after=trace(key,false,mountedMeleeTrial);
  expect(after.repeats+after.walls+after.raid+after.penetrations).toBe(0);
  expect(after.ordinaryAfterSpend).toBeGreaterThan(0);
  if(key==="K1"||key==="K3")expect(after.rearHits).toBeGreaterThanOrEqual(before.rearHits);
  if(key==="K3")expect(after.firstBow).toBeGreaterThan(0);
  if(key==="K5")expect(after.blocked).toBeGreaterThan(0);
  if(key==="K6")expect(after.impacts).toBe(0);
  if(key==="M1")expect(after.roles).toBe(10);
},30000);

it("widens a real mounted line and lands later-rank impacts on a broad front",()=>{
  const old=trace("K1",false,wedgeTrial,true), a=trace("K1",false,impactLineTrial,true);
  const near=a.approach.filter(([tick])=>tick<=a.firstImpact).at(-1)!;
  const oldNear=old.approach.filter(([tick])=>tick<=old.firstImpact).at(-1)!;
  expect(a.repeats+a.walls+a.raid).toBe(0);
  expect(near[1]).toBeGreaterThan(oldNear[1]+15);
  expect(near[1]).toBeGreaterThan(near[2]*2);
  expect(a.rearImpact).toBeGreaterThan(old.rearImpact);
},30000);

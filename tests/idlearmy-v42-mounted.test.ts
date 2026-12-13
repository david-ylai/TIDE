import { it,expect } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { cavalryScenario, mountedEnvelopeScenario, wideCavalryScenario, type CavalryCase } from "../src/idlearmy/data/c3-scenarios";
import { motion, sample, over } from "./fixtures/arms-motion";
import { bowAscentTrial, impactLineTrial, mountedEnvelopeTrial, mountedMeleeTrial, mountedRejoin, terrainMarchTrial,
  mountedFootprintTrial, mountedRoutingTrial, tacticsTrial, wedgeTrial } from "../src/idlearmy/battle/runtime";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { bodyPathClear } from "../src/battle-core/contact-space";

function trace(key:CavalryCase,outer=false,rules=impactLineTrial,wide=false,
  layout?: Parameters<typeof mountedEnvelopeScenario>[0], compact=false){
  const input=withBattleRules(layout?mountedEnvelopeScenario(layout):wide?wideCavalryScenario():cavalryScenario(key,outer),rules);
  const s=new ScenarioBattle(input),b=s.battle;
  const riders=b.store.units.filter(u=>u.kind==="cavalry");
  const traces=new Map(riders.map(u=>[u.id,{...motion(u),team:u.team,rear:u.slotY*(u.team===0?1:-1)>0,
    ready:0,blocked:0,impact:0,spent:0,attack:0,hits:[] as number[],postMove:0,postFight:0,
    death:0, queue:0, queueIdle:0, file:0, fileIdle:0,fileStreak:0,fileMax:0,
    run:0, reason:"", path:[] as unknown[], starts:[] as number[],
    postDistance:0, orbit:0, orbitRun:0, orbitMax:0, orbitSamples:[] as [number,number,number][],
    allyBlock:0, lastAllyBlock:0, fill:[] as number[], deepOverlap:0, turnWait:0 }]));
  const roles=new Set<string>(),seen=new Set<string>();
  let firstBow=0,repeats=0,raid=0,penetrations=0;
  let narrowNose=0,sideHits=0;
  let firstImpact=0;
  const approach: number[][]=[];
  const sideRiders=new Set<number>();
  let lineTicks=0, wedgeTicks=0, dualTicks=0, broadTicks=0, centralIdlePeak=0;
  const red = b.squads.filter(s=>s.team===1).map(s=>({
    squad:s.id, hits:new Set<number>(), contact:0, shoulder:0, lateral:0, last:[0,0,0], directions:[0,0,0],
    path: [] as number[][],
  }));
  b.events.subscribe(e=>{
    const t=traces.get(e.sourceId??-1),v=traces.get(e.targetId??-1);
    if(v&&e.type==="chargeBlocked")v.blocked=b.tick;
    if(v&&e.type==="death")v.death=b.tick;
    if(layout&&e.type==="damage"&&e.sourceId!==null&&e.observation&&!e.observation.charge&&e.amount>0) {
      const u=b.store.require(e.sourceId);
      const flank=red.find(v=>v.squad===u.squad);
      if(flank) {
        const foe=b.store.require(e.targetId!);
        const side=Math.abs(u.x-foe.x)>Math.abs(u.y-foe.y);
        const sector=side?(u.x<foe.x?0:2):1;
        flank.hits.add(u.id);
        flank.directions[sector]++;
        flank.last[sector]=b.tick;
        if(side) flank.lateral||=b.tick;
      }
    }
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
    const unitPlans=compact ? new Map(b.describeContactLine()?.map(p=>[p.id,p])) : plans;
    if(compact && !layout && !firstImpact && riders.some(u=>u.hp>0 &&
      b.regimentalFormation.commands.get(u.regimentId!)?.flankManeuver?.impactLine))lineTicks++;
    if(layout) {
      const blue=b.store.units.filter(u=>u.hp>0&&u.team===0), lead=blue[0];
      const flank=lead&&b.regimentalFormation.commands.get(lead.regimentId!)?.flankManeuver;
      if(flank?.impactLine&&!firstImpact)lineTicks++;
      if(flank?.mountedApproach&&!flank.impactLine&&!firstImpact)wedgeTicks++;
      if(blue.length) {
        const x=blue.reduce((v,u)=>v+u.x/blue.length,0), y=blue.reduce((v,u)=>v+u.y/blue.length,0);
        let centralIdle=0;
        for(const f of red) {
          const live=b.store.units.filter(u=>u.squad===f.squad&&u.hp>0);
          if(!live.length)continue;
          const cx=live.reduce((v,u)=>v+u.x/live.length,0),cy=live.reduce((v,u)=>v+u.y/live.length,0);
          if(live.some(u=>blue.some(v=>Math.hypot(u.x-v.x,u.y-v.y)<=b.terrain.attackRange(u)+v.stats.radius&&
            b.terrain.canAttack(u,v,false)))) f.contact||=b.tick;
          if(b.tick%5===0)f.path.push([b.tick,Math.round(cx),Math.round(cy)]);
          if(Math.abs(cx-x)>Math.abs(cy-y)&&Math.abs(cx-x)<70&&live.some(u=>u.moving))f.shoulder||=b.tick;
          if(f!==red[0]&&red[0].contact)centralIdle+=live.filter(u=>Math.abs(u.x-x)<24&&Math.hypot(u.x-x,u.y-y)<80&&
            u.attackAt<0&&u.cooldown<=b.time&&!u.moving).length;
        }
        centralIdlePeak=Math.max(centralIdlePeak,centralIdle);
        if(red.length===3&&[red[0].last[1],red[1].last[0],red[2].last[2]].every(t=>t>0&&b.tick-t<20))dualTicks++;
        if(blue.length>=10&&!firstImpact&&Math.max(...blue.map(u=>u.x))-Math.min(...blue.map(u=>u.x))>
          2*(Math.max(...blue.map(u=>u.y))-Math.min(...blue.map(u=>u.y))))broadTicks++;
        if(b.tick%4===0&&b.tick<120)approach.push([b.tick,Math.round(Math.max(...blue.map(u=>u.x))-Math.min(...blue.map(u=>u.x))),
          Math.round(Math.max(...blue.map(u=>u.y))-Math.min(...blue.map(u=>u.y)))]);
      }
    }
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
          (v.team===u.team ? (b.terrain.friendlyRadius(u)+b.terrain.friendlyRadius(v))*b.terrain.localBodyClearance!.friendly :
            (u.stats.radius+v.stats.radius)*b.terrain.opposingPathScale));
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
        const lastGap=t.orbitSamples.at(-1)?.[1];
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
        if(compact) {
          const order=unitPlans?.get(u.id), soft=b.configuration.rules.balance.softCollision;
          t.turnWait+=Number(u.movementWait==="turn");
          if (order && u.movementWait==="body") {
            const dx=order.point.x-u.x,dy=order.point.y-u.y,d=Math.hypot(dx,dy);
            const step=Math.min(d,u.stats.speed/b.hz)/(d||1);
            const goal={x:u.x+dx*step,y:u.y+dy*step};
            // Count a blocked intended leg only when the independent enemy-only
            // check is clear but the same sweep finds a friendly blocker.
            if (d>.1 && b.terrain.canMove(u,goal,u.stats.radius) &&
                bodyPathClear(u,goal,b.index,false,u,true,0,b.terrain.opposingPathScale,b.terrain.friendlyRadius) &&
                !bodyPathClear(u,goal,b.index,false,u,true,soft,0,b.terrain.friendlyRadius)) {
              t.allyBlock++;
              t.lastAllyBlock||=b.tick;
            }
          }
          if(t.lastAllyBlock && length>.5 && lastGap!==undefined && lastGap-gap>.5) {
            t.fill.push(b.tick-t.lastAllyBlock);
            t.lastAllyBlock=0;
          }
          if(b.index.nearby(u.x,u.y,u.stats.radius,u.team).some(v=>v.id!==u.id&&v.hp>0&&
            Math.hypot(v.x-u.x,v.y-u.y)<.7*soft*(b.terrain.friendlyRadius(v)+b.terrain.friendlyRadius(u)))) t.deepOverlap++;
        }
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
  const tracked = key==="M1" ? traces.get(144) : undefined;
  const fill=rows.flatMap(r=>r.fill).sort((a,b)=>a-b);
  const report={key,outer,wide,layout,tick:b.tick,firstBow,firstImpact,repeats,raid,roles:roles.size,penetrations,
    walls:rows.reduce((n,t)=>n+t.walls,0),blocked:rows.filter(t=>t.blocked).length,
    impacts:rows.filter(t=>t.impact).length,ordinary:rows.filter(t=>t.hits.length).length,
    rearImpact:rear.filter(t=>t.impact).length,
    follow:rows.filter(t=>t.impact&&t.hits.length).length,rear:rear.length,rearHits:rear.filter(t=>t.hits.length).length,
    idle:over(rows),turns:rows.reduce((n,t)=>n+t.turns,0),reversals:rows.reduce((n,t)=>n+t.reversals,0),
    narrowNose,sideHits,sideRiders:sideRiders.size,approach,
    orbit: rows.reduce((sum,t)=>sum+t.orbit,0), orbitRiders: rows.filter(t=>t.orbitMax>=10).length,
    allyBlocks:rows.reduce((n,t)=>n+t.allyBlock,0), deepOverlap:rows.reduce((n,t)=>n+t.deepOverlap,0),
    turnWait:rows.reduce((n,t)=>n+t.turnWait,0), fillCount:fill.length, fillMedian:fill[Math.floor(fill.length/2)]??null,
    ordinaryAfterSpend: rows.filter(t=>t.hits.some(tick=>tick>=t.spent&&t.spent>0)).length,
    lineTicks,wedgeTicks,broadTicks,dualTicks,centralIdlePeak,power:b.powers,
    red:red.map(({hits,...f})=>({...f,hits:[...hits]})),
    maxAuthorizedClearWait:Math.max(...rows.map(t=>t.fileMax)),
    rider144: tracked && { orbit:tracked.orbit, firstHit:tracked.hits[0]??0 }};
  if (compact) {
    const {approach: poses,red: sides,...summary}=report;
    console.info("C38",rules.rulesVersion,JSON.stringify({...summary,
      atImpact: poses.filter(([tick])=>tick<=firstImpact).at(-1),
      sides: sides.map(s=>({ contact:s.contact,lateral:s.lateral,hits:s.hits.length,directions:s.directions })),
      examples: [...new Set([...(key==="M1"?rows.filter(t=>t.id===144):[]),
        ...[...rows].sort((a,b)=>b.orbit-a.orbit).slice(0,2)])].map(t=>({
        id:t.id, spent:t.spent, ordinary:t.hits[0]??null, orbit:t.orbit, turnWait:t.turnWait, allyBlock:t.allyBlock,
        // Bound the path sample to the first recovery window of the outlier.
        legs:t.path.filter(p=>(p as number[])[0]>=t.spent).slice(0,8),
      })),
    }));
  } else console.info("RIDERS",rules.rulesVersion,JSON.stringify(report),JSON.stringify(rows));
  s.dispose();
  return report;
}

it.each(["M1","K1","K3","K13","K5"] as const)("C.3.9 preserves live mounted engagements: %s",scene=>{
  const key=scene==="K13"?"K1":scene, layout=scene==="K13"?"local":undefined;
  const before=trace(key,false,mountedFootprintTrial,false,layout,true);
  const after=trace(key,false,mountedRoutingTrial,false,layout,true);
  expect(after.repeats+after.walls+after.raid+after.penetrations).toBe(0);
  expect(after.ordinaryAfterSpend).toBeGreaterThan(0);
  expect(after.firstImpact).toBe(before.firstImpact);
  if(scene==="M1") {
    expect(after.ordinary).toBeGreaterThanOrEqual(before.ordinary);
    expect(after.rearHits).toBeGreaterThanOrEqual(before.rearHits);
    expect(after.orbit).toBeLessThan(before.orbit);
    expect(after.orbitRiders).toBeLessThan(before.orbitRiders);
    expect(after.rider144!.firstHit).toBeGreaterThan(0);
    expect(after.rider144!.orbit).toBeLessThan(before.rider144!.orbit);
  }
  if(scene==="K3")expect(after.firstBow).toBeGreaterThan(0);
  if(scene==="K1")expect(after.lineTicks).toBeGreaterThan(0);
  if(scene==="K5")expect(after.blocked).toBeGreaterThan(0);
  if(scene==="K13") {
    expect(after.lineTicks).toBe(0);
    expect(after.wedgeTicks).toBeGreaterThan(0);
    expect(after.red.slice(1).every(r=>r.lateral>0)).toBe(true);
  }
},30000);

it.each(["K1","K3","M1","K13","K6"] as const)("C.3.8 compares the same input: %s",scene=>{
  const key=scene==="K13"?"K1":scene;
  const layout=scene==="K13"?"local":undefined;
  const before=trace(key,false,mountedEnvelopeTrial,false,layout,true);
  const after=trace(key,false,mountedFootprintTrial,false,layout,true);
  expect(after.repeats+after.walls+after.raid+after.penetrations).toBe(0);
  expect(after.ordinaryAfterSpend).toBeGreaterThan(0);
  if(scene==="K1") {
    expect(after.impacts).toBeGreaterThan(0);
    expect(after.lineTicks).toBeGreaterThan(0);
  }
  if(scene==="K3")expect(after.firstBow).toBeGreaterThan(0);
  if(scene==="M1")expect(after.roles).toBe(10);
  if(scene==="K6") {
    expect(after.impacts).toBe(0);
    expect(after.maxAuthorizedClearWait).toBeLessThan(20);
  }
  if(scene==="K13") {
    expect(after.lineTicks).toBe(0);
    expect(after.wedgeTicks).toBeGreaterThan(0);
    expect(after.red.slice(1).every(r=>r.lateral>0)).toBe(true);
  }
  expect(after.firstImpact).toBe(before.firstImpact);
},30000);

it("C.3.8 retains front pike bracing and subsequent ordinary melee",()=>{
  const after=trace("K5",false,mountedFootprintTrial,false,undefined,true);
  expect(after.blocked).toBeGreaterThan(0);
  expect(after.ordinaryAfterSpend).toBeGreaterThan(0);
  expect(after.repeats+after.walls).toBe(0);
},30000);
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

it.each(["local","distant","foot","open"] as const)("conditional impact and real contact: %s",layout=>{
  const old=trace("K1",false,bowAscentTrial,false,layout,layout==="foot");
  const now=trace("K1",false,layout==="foot"?mountedFootprintTrial:mountedEnvelopeTrial,false,layout,layout==="foot");
  expect(now.walls+now.repeats+now.raid).toBe(0);
  expect(now.red[0].hits.length).toBeGreaterThan(0);
  if(layout==="foot") { expect(now.red).toEqual(old.red); return; }
  expect(now.impacts).toBeGreaterThan(0);
  expect(now.ordinaryAfterSpend).toBeGreaterThan(0);
  if(layout==="local"){
    expect(now.wedgeTicks).toBeGreaterThan(0);
    expect(now.lineTicks).toBe(0);
    const beforeWidth=old.approach.filter(([t])=>t<=old.firstImpact).at(-1)![1];
    const nowWidth=now.approach.filter(([t])=>t<=now.firstImpact).at(-1)![1];
    expect(nowWidth).toBeLessThan(beforeWidth);
    expect(now.red[1].directions[0]).toBeGreaterThan(1);
    expect(now.red[2].directions[2]).toBeGreaterThan(1);
    expect(now.dualTicks).toBeGreaterThan(0);
  } else {
    expect(now.lineTicks).toBeGreaterThan(0);
    expect(now.broadTicks).toBeGreaterThan(0);
  }
},30000);

it.each(["K1","K3"] as const)("historical formation and bow policies remain selectable: %s",key=>{
  for(const version of [terrainMarchTrial,wedgeTrial,tacticsTrial,mountedEnvelopeTrial]){
    const result=trace(key,false,version);
    expect(result.walls+result.repeats+result.raid).toBe(0);
    if(key==="K3")expect(result.firstBow).toBeGreaterThan(0);
  }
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

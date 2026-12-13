import { expect, it } from "vitest";
import { configureUnitCatalog, resolveArchetype } from "../src/idlearmy/battle/unit-archetypes";
import { playtestUnitCatalog } from "../src/idlearmy/data/unit-archetypes";
import { v43UnitTrial } from "../src/idlearmy/data/v43-configurations";
import { mountedRoutingTrial, snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { unitReviewScenario } from "../src/idlearmy/data/v43-review";
import { makeBattle } from "./fixtures/idlearmy-movement";
import { classifyHitDirection, legalThrust } from "../src/battle-core/melee-behavior";
import { segmentDistance } from "../src/battle-core/contact-space";
import { runHeadless } from "../src/idlearmy/battle/headless";
import { bridgeScenario } from "../src/idlearmy/data/bridge-review";
import { phaseDScenario } from "../src/idlearmy/data/phase-d-scenes";
import { v43BridgeConfigurations } from "../src/idlearmy/data/v43-configurations";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { createCharge } from "../src/battle-core/charge";
import { createTiming } from "../src/battle-core/timing";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";

it("A / R053-R054 resolves five archetypes, projects tactical data and rejects invalid profiles", () => {
  for(const id of ["swordsman","shield","spearman","archer","cavalry"] as const) {
    const unit=resolveArchetype(playtestUnitCatalog,id);
    const battle=makeBattle([{kind:id,x:480,y:700}],[{kind:"infantry",x:480,y:300}],{configuration:v43UnitTrial});
    const soldier=battle.store.units[0];
    expect(soldier.stats).toEqual(unit.stats);
    expect(soldier.archetypeId).toBe(id);
    expect(battle.view.store.units[0].archetypeId).toBe(id);
    expect(unit.weight).toBe("pending-design");
  }
  const old=resolveArchetype(playtestUnitCatalog,"infantry");
  expect(Object.isFrozen(resolveArchetype(playtestUnitCatalog,"cavalry").charge)).toBe(true);
  expect(Object.isFrozen(resolveArchetype(playtestUnitCatalog,"shield").behavior!.frontDefense)).toBe(true);
  expect(old.id).toBe("swordsman");
  expect(v43UnitTrial.rules.balance.projectileSpeed).toBe(playtestUnitCatalog.archer.projectileSpeed);
  expect(v43UnitTrial.rules.balance.pikeFrontalDot).toBe(playtestUnitCatalog.spearman.braceDot);
  expect(v43UnitTrial.rules.balance.chargeRunup).toBe(playtestUnitCatalog.cavalry.charge!.runup);
  for(const bad of [NaN,Infinity,-1,0]) expect(()=>resolveArchetype(playtestUnitCatalog,"swordsman",{hp:bad})).toThrow();
  expect(()=>configureUnitCatalog(mountedRoutingTrial,{...playtestUnitCatalog,
    archer:{...playtestUnitCatalog.archer,projectileSpeed:NaN}},"invalid")).toThrow();
  const changed=resolveArchetype(playtestUnitCatalog,"swordsman",{hp:200});
  expect(changed.stats.hp).toBe(200);
  expect(playtestUnitCatalog.swordsman.stats.hp).not.toBe(200);
  expect(Object.isFrozen(v43UnitTrial.unitCatalog!.swordsman.stats)).toBe(true);
  expect(()=>makeBattle([{kind:"swordsman",x:480,y:700}],[{kind:"infantry",x:480,y:300}],
    {configuration:mountedRoutingTrial})).toThrow();
  console.info("V43-CATALOG",JSON.stringify(playtestUnitCatalog));
});

it("A / R053 injects real HP, attack, armor, interval, movement, range and body size", () => {
  const stats={...playtestUnitCatalog.swordsman.stats,hp:200,damage:9,armor:.2,interval:.7,windup:.15,range:30,speed:50,radius:4.8};
  const config=configureUnitCatalog(mountedRoutingTrial,{...playtestUnitCatalog,
    swordsman:{...playtestUnitCatalog.swordsman,stats}},"test-v43-injection");
  const b=makeBattle([{kind:"swordsman",x:480,y:640}],[{kind:"shield",x:480,y:580}],
    {configuration:config,stationaryRed:true});
  const unit=b.store.units[0],start={x:unit.x,y:unit.y};
  const starts:number[]=[],hits:number[]=[];
  b.events.subscribe(e=>{
    if(e.sourceId!==unit.id)return;
    if(e.type==="attackStarted")starts.push(e.tick);
    if(e.type==="damage"&&e.amount>0)hits.push(e.tick);
  });
  for(let i=0;i<160&&b.acceptsCommands;i++)b.step();
  expect(unit.stats).toEqual(stats);
  expect(unit.hp).toBeLessThanOrEqual(200);
  expect(Math.hypot(unit.x-start.x,unit.y-start.y)).toBeGreaterThan(10);
  expect(starts.length).toBeGreaterThan(2);
  expect(hits.length).toBeGreaterThan(2);
  expect(hits[0]-starts[0]).toBeGreaterThanOrEqual(2);
  for(let i=1;i<starts.length;i++)expect(starts[i]-starts[i-1]).toBeGreaterThanOrEqual(14);
  console.info("V43-INJECTION",JSON.stringify({starts,hits,distance:Math.hypot(unit.x-start.x,unit.y-start.y)}));
});

it("B / R056 traces actual front, side and back projectile damage without fake blocks", () => {
  const run=(heading:number,factor=.8)=>{
    const base=factor===.8?v43UnitTrial:configureUnitCatalog(mountedRoutingTrial,{...playtestUnitCatalog,
      shield:{...playtestUnitCatalog.shield,behavior:{...playtestUnitCatalog.shield.behavior!,
        frontDefense:{dot:.7,damageFactor:factor}}}},"test-v43-inactive-defense");
    const config=snapshotBattleConfiguration({...base,rules:{...base.rules,
      balance:{...base.rules.balance,facingTurnRate:0}}});
    const b=makeBattle([{kind:"archer",x:480,y:650}],[{kind:"shield",x:480,y:510}],
      {configuration:config,profile:stats=>({...stats,speed:0})});
    for(const u of b.store.units)if(u.team===1)u.heading=heading;
    const hp=new Map(b.store.units.map(u=>[u.id,u.hp]));
    const blocks:object[]=[],damage:{sector:string;amount:number;factor:number}[]=[],identities=new Set<string>();
    b.events.subscribe(e=>{
      if(e.type==="shieldBlocked"){
        expect(e.prevented).toBeGreaterThan(0);expect(e.sector).toBe("front");
        expect(e.attackId).not.toBeNull();expect(e.impactId).not.toBeNull();blocks.push(e);
        const id=`${e.sourceId}:${e.targetId}:${e.attackId}:${e.impactId}`;
        expect(identities.has(id)).toBe(false);identities.add(id);
      }
      if(e.type==="damage"&&e.observation?.target.team===1) {
        expect(hp.get(e.targetId!)!-b.store.require(e.targetId!).hp).toBeCloseTo(e.amount,10);
        hp.set(e.targetId!,b.store.require(e.targetId!).hp);
        expect(Object.isFrozen(e.observation.defense)).toBe(true);
        damage.push({sector:e.observation.defense!.sector,amount:e.amount,factor:e.observation.defense!.factor});
      }
    });
    for(let t=0;t<65&&b.acceptsCommands;t++)b.step();
    expect(b.events.diagnostics.failures).toBe(0);
    expect(damage.length).toBeGreaterThan(5);
    return {blocks:blocks.length,damage};
  };
  const front=run(Math.PI),side=run(Math.PI/2),back=run(0);
  expect(front.blocks).toBeGreaterThan(0);
  expect(side.blocks+back.blocks).toBe(0);
  expect(front.damage.every(e=>e.factor===.8&&e.sector==="front")).toBe(true);
  expect(side.damage.every(e=>e.factor===1&&e.sector==="side")).toBe(true);
  expect(back.damage.every(e=>e.factor===1&&e.sector==="back")).toBe(true);
  expect(front.damage[0].amount).toBeCloseTo(back.damage[0].amount*.8,10);
  expect(run(Math.PI,1).blocks).toBe(0);
  expect(classifyHitDirection({x:0,y:0,heading:0},{x:0,y:-10},.7).sector).toBe("front");
  console.info("V43-SHIELD",JSON.stringify({front:front.blocks,side:side.blocks,back:back.blocks,
    damage:[front.damage[0],side.damage[0],back.damage[0]]}));
});

it("B / R055-R058 sustains real cross-formation pike support without illegal thrusts", () => {
  const s=new ScenarioBattle(unitReviewScenario("U2")),b=s.battle;
  let support=0,hits=0;
  b.events.subscribe(e=>{
    if(e.type!=="attackHit"||e.amount<=0||e.sourceId===null||e.targetId===null)return;
    const u=b.store.require(e.sourceId),v=b.store.require(e.targetId);
    if(u.kind!=="spearman"||u.team!==0)return;
    hits++;
    expect(Math.hypot(u.x-v.x,u.y-v.y)).toBeLessThanOrEqual(b.terrain.attackRange(u)+v.stats.radius+.001);
    expect(b.terrain.canAttack(u,v,false)).toBe(true);
    if(b.store.units.some(g=>g.team===u.team&&g.meleeStyle==="shield"&&g.formationId!==u.formationId&&g.hp>0&&
      (g.x-u.x)*(v.x-u.x)+(g.y-u.y)*(v.y-u.y)>0&&segmentDistance(u,v,g)<g.stats.radius))support++;
  });
  for(let tick=0;tick<400&&b.acceptsCommands;tick++)s.advance();
  expect(b.events.diagnostics.failures).toBe(0);
  expect(support).toBeGreaterThan(0);expect(hits).toBeGreaterThan(support);
  console.info("V43-PIKE",JSON.stringify({hits,support,dead:b.store.dead}));
  s.dispose();
});

it("B / R054-R058 accepts an injected weapon cone without inventing a production angle", () => {
  const behavior={...playtestUnitCatalog.spearman.behavior!,attackDot:.5};
  const configuration=configureUnitCatalog(mountedRoutingTrial,{...playtestUnitCatalog,
    spearman:{...playtestUnitCatalog.spearman,behavior}},"test-v43-weapon-cone");
  const b=makeBattle([{kind:"spearman",x:480,y:700}],[{kind:"swordsman",x:480,y:300}],{configuration});
  const source={...b.store.units[0],x:480,y:550,heading:0},target={...b.store.units[11],x:480,y:535};
  expect(b.configuration.rules.meleeBehaviors!.pike!.attackDot).toBe(.5);
  expect(legalThrust(behavior,source,target,b.index)).toBe(true);
  expect(legalThrust(behavior,source,{...target,x:495,y:550},b.index)).toBe(false);
  expect(playtestUnitCatalog.spearman.behavior!.attackDot).toBeUndefined();
});

it("B / R060 compares real swordsman expansion on open ground and a one-formation bridge",()=>{
  const results=[];
  for(const constrained of [false,true]) {
    const configuration=constrained?v43BridgeConfigurations[0]:v43UnitTrial;
    const red=prototypeArmy("red",[["shield",25,480,550]]);
    const s=new ScenarioBattle({...unitReviewScenario("U1"),configurationVersion:configuration.version,rulesVersion:configuration.rulesVersion,
      scene:{terrain:constrained?"bridge":"plains"},armies:[
        prototypeArmy("blue",[["swordsman",25,480,690]]),{...red,holds:{"line-0":58}},
      ]});
    const b=s.battle,participants=new Set<number>();
    let width=0,violations=0,first=0;
    b.events.subscribe(e=>{if(e.type==="damage"&&e.observation?.source.team===0&&e.amount>0){participants.add(e.sourceId!);first ||= b.tick;}});
    while(b.acceptsCommands&&b.tick<500) {
      s.advance();
      const blue=b.store.units.filter(u=>u.team===0&&u.hp>0);
      if(first&&blue.length)width=Math.max(width,Math.max(...blue.map(u=>u.x+u.stats.radius))-Math.min(...blue.map(u=>u.x-u.stats.radius)));
      for(const u of b.store.units)if(u.hp>0&&!b.terrain.canMove({x:u.prevX,y:u.prevY},u,u.stats.radius))violations++;
    }
    expect(participants.size).toBeGreaterThan(10);expect(violations).toBe(0);
    results.push({constrained,width,participants:participants.size,tick:b.tick,position:b.store.units.map(u=>[u.x,u.y,u.hp])});
    s.dispose();
  }
  expect(results[1].position).not.toEqual(results[0].position);
  console.info("V43-SWORD",JSON.stringify(results.map(({constrained,width,participants,tick})=>({constrained,width,participants,tick}))));
},20000);

it.each(["U3","U4"] as const)("C / %s keeps real projectile flight, HP changes and legal highland navigation", key=>{
  const s=new ScenarioBattle(unitReviewScenario(key)),b=s.battle;
  const launches=new Map<number,{tick:number;due:number}>();
  let hits=0,late=0,violations=0;
  const hp=new Map(b.store.units.map(u=>[u.id,u.hp]));
  b.events.subscribe(e=>{
    if(e.type==="projectileLaunched") launches.set(e.impactId,{tick:e.tick,due:e.dueTick});
    if(e.type==="attackHit"&&e.impactId!==null&&e.amount>0) {
      const launch=launches.get(e.impactId);
      expect(launch).toBeDefined();
      expect(e.tick).toBeGreaterThan(launch!.tick);
      expect(e.tick).toBeGreaterThanOrEqual(launch!.due);
      hits++;if(e.tick>300)late++;
    }
    if(e.type==="damage") {
      expect(hp.get(e.targetId!)!-b.store.require(e.targetId!).hp).toBeCloseTo(e.amount,10);
      hp.set(e.targetId!,b.store.require(e.targetId!).hp);
    }
  });
  while(b.acceptsCommands&&b.tick<1600) {
    s.advance();
    for(const u of b.store.units)if(u.hp>0&&!b.terrain.canMove({x:u.prevX,y:u.prevY},u,u.stats.radius))violations++;
  }
  expect(b.events.diagnostics.failures).toBe(0);
  expect(hits).toBeGreaterThan(10);expect(late).toBeGreaterThan(0);
  expect(violations).toBe(0);expect(s.summary().status).toBe("settled");
  console.info("V43-BOW",key,JSON.stringify({tick:b.tick,launches:launches.size,hits,late,violations}));
  s.dispose();
},20000);

it("D / R059-R066 compares actual front pikes, no pikes, and a flank approach",()=>{
  const results=[];
  for(const test of ["pike-front","sword-front","pike-flank"] as const) {
    const point=test==="pike-flank"?{x:809,y:431}:{x:480,y:760};
    const s=new ScenarioBattle({...unitReviewScenario("U6"),armies:[
      prototypeArmy("blue",[["cavalry",20,point.x,point.y]]),
      prototypeArmy("red",[[test==="sword-front"?"swordsman":"spearman",20,480,431]]),
    ]});
    const b=s.battle;
    let blocked=0,impact=0,ordinary=0;
    b.events.subscribe(e=>{
      if(e.type==="chargeBlocked") {
        blocked++;
        const p=b.store.require(e.sourceId!),r=b.store.require(e.targetId!);
        const dx=r.x-p.x,dy=r.y-p.y,d=Math.hypot(dx,dy);
        expect((dx*Math.sin(p.heading)-dy*Math.cos(p.heading))/d).toBeGreaterThan(b.configuration.rules.balance.pikeFrontalDot);
      }
      if(e.type==="chargeImpact"&&e.team===0)impact++;
      if(e.type==="damage"&&e.observation?.source.kind==="cavalry"&&!e.observation.charge&&e.amount>0)ordinary++;
    });
    while(b.acceptsCommands&&b.tick<1000)s.advance();
    expect(b.events.diagnostics.failures).toBe(0);
    results.push({test,blocked,impact,ordinary,tick:b.tick});
    s.dispose();
  }
  expect(results[0].blocked).toBeGreaterThan(0);expect(results[1].blocked).toBe(0);
  const charge=createCharge(v43UnitTrial.rules,createTiming(v43UnitTrial.rules));
  const b=makeBattle([{kind:"cavalry",x:480,y:700}],[{kind:"spearman",x:480,y:300}],{configuration:v43UnitTrial});
  const p={...b.store.units[11],x:0,y:0,heading:0,moving:false,brace:{heading:0,readyAt:0}};
  const rider={...b.store.units[0],x:0,y:-18};
  expect(charge.isBracedAgainst(p,rider,1)).toBe(true);
  expect(charge.isBracedAgainst(p,{...rider,x:18,y:0},1)).toBe(false);
  console.info("V43-CHARGE",JSON.stringify(results));
},20000);

it("D / R066 respects a real obstacle during the existing cavalry-to-bows flank approach",()=>{
  const input=withBattleRules(cavalryScenario("K3"),v43UnitTrial);
  const s=new ScenarioBattle({...input,commands:[{type:"testBlockers",tick:0,expectedAccepted:true,
    obstacles:[{x:600,y:510,width:180,height:40}]}]}),b=s.battle;
  let illegal=0,bowHits=0;
  b.events.subscribe(e=>{if(e.type==="damage"&&e.amount>0&&e.observation?.source.kind==="cavalry"&&
    e.observation.target.kind==="archer")bowHits++;});
  while(b.acceptsCommands&&b.tick<800) {
    s.advance();
    for(const u of b.store.units)if(u.hp>0&&!b.terrain.canMove({x:u.prevX,y:u.prevY},u,u.stats.radius))illegal++;
  }
  expect(illegal).toBe(0);expect(b.events.diagnostics.failures).toBe(0);
  expect(s.summary().commands.rejected).toBe(0);
  console.info("V43-FLANK-WALL",JSON.stringify({illegal,bowHits,tick:b.tick,outcome:b.result?.reason}));
  s.dispose();
},20000);

it("E / retains the pre-change V4.2 full-state and logical-event golden hashes",async()=>{
  const moduleName="node:crypto";
  type Hash={update(data:string):Hash;digest(format:"hex"):string};
  const {createHash}=await import(moduleName) as {createHash(kind:"sha256"):Hash};
  for(const [input,expectedState,expectedEvents] of [
    [bridgeScenario(1),"c6fdc81282c1295c6848eea3fa8f5164f505c157d55aa2c49c07e66faf661b03","9e4d3ef177681c702ae4930346d20371113a8161e5df8d4bc672e9ce5588fed7"],
    [phaseDScenario("DDM"),"6839f928cd4bccd004855c7c170b992c6d068aa720e8746ba8900d97af486f04","af27e0df2c8bb9defd30b30f30acbdcb6d1f5d7b97a4df07c32ec479b44f6417"],
  ] as const) {
    const state=createHash("sha256"),facts=createHash("sha256");
    runHeadless(input,{
      onTick:b=>state.update(JSON.stringify([b.tick,b.store.units.map(u=>[
        u.id,u.hp,u.x,u.y,u.heading,u.target,u.attackAt,u.cooldown,u.chargeSpent,u.movementIntent,
      ])])),
      onEvent:e=>facts.update(JSON.stringify(Object.fromEntries(Object.entries(e).filter(([key])=>key!=="sessionId"&&key!=="eventId")))),
    });
    expect(state.digest("hex")).toBe(expectedState);expect(facts.digest("hex")).toBe(expectedEvents);
  }
},20000);

it("E / replays the new five-unit catalog and all defense facts exactly",async()=>{
  const moduleName="node:crypto";
  type Hash={update(data:string):Hash;digest(format:"hex"):string};
  const {createHash}=await import(moduleName) as {createHash(kind:"sha256"):Hash};
  const trace=(s:ScenarioBattle)=>{
    const state=createHash("sha256"),facts=createHash("sha256");
    s.battle.events.subscribe(e=>facts.update(JSON.stringify(Object.fromEntries(Object.entries(e).filter(([key])=>key!=="sessionId"&&key!=="eventId")))));
    const read=()=>state.update(JSON.stringify([s.battle.tick,s.battle.store.units.map(u=>[
      u.id,u.hp,u.x,u.y,u.heading,u.target,u.attackAt,u.cooldown,u.stats,u.chargeSpent,u.movementIntent,u.archetypeId,
    ])]));
    read();while(s.battle.acceptsCommands){s.advance();read();}
    expect(s.battle.events.diagnostics.failures).toBe(0);
    return {state:state.digest("hex"),events:facts.digest("hex"),summary:s.summary()};
  };
  const source=new ScenarioBattle(unitReviewScenario("U8")),first=trace(source);
  const replay=new ScenarioBattle(source.replayRecord().input);
  expect(trace(replay)).toEqual(first);
  console.info("V43-REPLAY",first.state,first.events);
  source.dispose();replay.dispose();
},20000);

it.each(["U1","U2","U3","U4","U5","U7","U8","K3"] as const)("E / %s preserves V4.2 HP, positions, targets, attacks and replay inputs tick by tick", key=>{
  const old=new ScenarioBattle(key==="K3"?withBattleRules(cavalryScenario("K3"),mountedRoutingTrial):unitReviewScenario(key,false));
  const current=new ScenarioBattle(key==="K3"?withBattleRules(cavalryScenario("K3"),v43UnitTrial):unitReviewScenario(key,true));
  const state=(s:ScenarioBattle)=>s.battle.store.units.map(u=>[
    u.id,u.team,u.armyId,u.formationId,u.role,u.kind,u.meleeStyle,u.slotX,u.slotY,
    u.hp,u.x,u.y,u.heading,u.target,u.attackAt,u.cooldown,u.stats,u.chargeSpent,u.movementIntent,
  ]);
  const facts=(s:ScenarioBattle)=>s.battle.view.events.filter(e=>e.type!=="shieldBlocked").map(e=>
    JSON.stringify(e,(k,v)=>["sessionId","eventId","sequence","defense","archetypeId"].includes(k)?undefined:v));
  const widths={sword:[] as number[],shield:[] as number[]},regiments=new Set<string>();
  const gaps:{id:number;formation:string;x:number;y:number;at:number;origins:Map<number,{x:number;y:number}>;
    filled?:{id:number;ticks:number}}[]=[];
  const frontIds=new Set(current.battle.store.units.filter(u=>u.team===0&&u.slotY===Math.min(
    ...current.battle.store.units.filter(p=>p.squad===u.squad).map(p=>p.slotY))).map(u=>u.id));
  current.battle.events.subscribe(e=>{
    if((key==="U1"||key==="U2")&&e.type==="death"&&e.targetId!==null&&frontIds.has(e.targetId)) {
      const unit=current.battle.store.require(e.targetId);
      gaps.push({id:unit.id,formation:unit.formationId!,x:unit.x,y:unit.y,at:e.tick,
        origins:new Map(current.battle.store.units.filter(u=>u.team===0&&u.formationId===unit.formationId&&u.hp>0)
          .map(u=>[u.id,{x:u.x,y:u.y}]))});
    }
    if(e.type==="damage"&&e.amount>0&&e.observation?.source.team===1) {
      const u=current.battle.store.require(e.sourceId!);
      if(u.archetypeId==="swordsman")regiments.add(u.formationId!);
    }
  });
  let ticks=0;
  while(old.battle.acceptsCommands&&ticks<1200) {
    old.advance();current.advance();ticks++;
    expect(state(current)).toEqual(state(old));expect(facts(current)).toEqual(facts(old));
    for(const gap of gaps)if(!gap.filled) {
      const filler=current.battle.store.units.find(u=>u.hp>0&&u.team===0&&u.formationId===gap.formation&&gap.origins.has(u.id)&&
        Math.hypot(u.x-gap.x,u.y-gap.y)<=u.stats.radius*1.5&&
        Math.hypot(u.x-gap.origins.get(u.id)!.x,u.y-gap.origins.get(u.id)!.y)>=u.stats.radius*.8);
      if(filler)gap.filled={id:filler.id,ticks:ticks-gap.at};
    }
    if(key==="U1"&&ticks>=30&&ticks%10===0)for(const style of ["sword","shield"] as const) {
      const xs=current.battle.store.units.filter(u=>u.hp>0&&u.meleeStyle===style).map(u=>u.x).sort((a,b)=>a-b);
      if(xs.length>=10)widths[style].push(xs[Math.floor(xs.length*.9)]-xs[Math.floor(xs.length*.1)]);
    }
  }
  expect(current.summary().outcome).toEqual(old.summary().outcome);
  expect(current.summary().tick).toBe(old.summary().tick);
  expect(current.battle.events.diagnostics.failures).toBe(0);
  const mean=(values:number[])=>values.reduce((a,b)=>a+b,0)/Math.max(1,values.length);
  if(key==="U1") {
    expect(widths.shield.length).toBeGreaterThan(0);
    expect(mean(widths.shield)).toBeLessThan(mean(widths.sword));
    console.info("V43-COHESION",JSON.stringify({sword:mean(widths.sword),shield:mean(widths.shield)}));
  }
  if(key==="U5")console.info("V43-SAME-KIND",JSON.stringify([...regiments]));
  if(key==="U1"||key==="U2")console.info("V43-NATURAL-FILL",key,JSON.stringify(gaps.map(g=>({
    casualty:g.id,formation:g.formation,tick:g.at,...g.filled,
  }))));
  console.info("V43-PARITY",key,ticks,JSON.stringify(current.summary().armies));
  old.dispose();current.dispose();
},20000);

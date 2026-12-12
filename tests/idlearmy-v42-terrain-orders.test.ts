import { expect, it } from "vitest";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { lineScenario } from "../src/idlearmy/data/c2-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { tacticsTrial } from "../src/idlearmy/battle/runtime";
import { entranceScenario } from "../src/idlearmy/data/entrance-scenario";
import { parseBattleScenario } from "../src/idlearmy/battle/scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";

it.each(["R4","R4B"] as const)("archers exchange legal damage without a climbing order on %s", key=>{
  const scene=lineScenario(key);
  const input=withBattleRules({...scene,armies:[scene.armies[0],prototypeArmy("red",[["archer",20,845,790]])]},tacticsTrial);
  const setup=scenarioSetup(input);
  const b=new ArmyBattle(setup);
  const launched=new Map<string,number>(), hits=[0,0], first=[0,0];
  const seen=[new Set<number>(),new Set<number>()];
  let badFlights=0;
  b.events.subscribe(e=>{
    if(e.sourceId===null) return;
    const u=b.store.require(e.sourceId);
    if(e.type==="projectileLaunched") {
      launched.set(String(e.attackId),b.tick);
      seen[u.team].add(u.id);
    }
    if(e.type==="attackHit"&&e.amount>0) {
      if(!(b.tick>(launched.get(String(e.attackId))??Infinity))) badFlights++;
      first[u.team] ||= b.tick;
      hits[u.team]++;
    }
  });
  while(b.tick<240 && b.acceptsCommands) {
    b.step();
    expect(b.store.units.every(u=>u.hp<=0 || (u.team===0 ? b.terrain.elevation(u)===1 : b.terrain.elevation(u)===0))).toBe(true);
  }
  console.info("BOW-HEIGHT",key,{first,hits,shooters:seen.map(s=>s.size)});
  expect(Math.min(...hits)).toBeGreaterThan(0);
  expect(badFlights).toBe(0);
});

it.each([false,true])("defends the entrance independently of sortie and officer loss (%s)",officerLoss=>{
  const scene=withBattleRules(entranceScenario(),tacticsTrial);
  const input=officerLoss?{...scene,commands:[{type:"officerDown" as const,tick:8,armyId:"red",formationId:"line-0",expectedAccepted:true}]}:scene;
  expect(parseBattleScenario(JSON.parse(JSON.stringify(input))).armies[1].holds).toEqual({"line-0":49});
  const s=new ScenarioBattle(input),b=s.battle;
  const shields=b.store.units.filter(u=>u.meleeStyle==="shield"), infantry=b.store.units.filter(u=>u.team===0&&u.kind==="infantry");
  const sorties=b.store.units.filter(u=>u.team===1&&u.meleeStyle==="sword");
  const origin=sorties.map(u=>({x:u.x,y:u.y}));
  const hits=new Map<string,number>();
  let support=0,shieldMax=0,attackerTop=0,shieldLoss=0,afterLoss=0;
  const tops=new Set<number>();
  b.events.subscribe(e=>{
    if(e.type==="death" && shields.some(u=>u.id===e.targetId)) shieldLoss ||= b.tick;
    if(e.type!=="attackHit" || e.amount<=0 || e.sourceId===null || e.targetId===null) return;
    const u=b.store.require(e.sourceId),v=b.store.require(e.targetId), k=u.team+":"+(u.meleeStyle??u.kind);
    hits.set(k,(hits.get(k)??0)+1);
    if(u.meleeStyle==="pike" && shields.some(a=>a.hp>0 && a.y>u.y && a.y<v.y && Math.abs(a.x-u.x)<12)) support++;
    if(u.meleeStyle==="shield" && shieldLoss && b.tick>shieldLoss) afterLoss++;
  });
  while(b.tick<660 && b.acceptsCommands) {
    s.advance();
    for(const u of shields) if(u.hp>0) shieldMax=Math.max(shieldMax,Math.hypot(u.x-850,u.y-506));
    for(const u of infantry) if(u.hp>0 && b.terrain.elevation(u)===1) {
      tops.add(u.id); attackerTop ||= b.tick;
    }
  }
  const sortie=Math.max(...sorties.map((u,i)=>Math.hypot(u.x-origin[i].x,u.y-origin[i].y)));
  console.info("ENTRANCE",{hits:[...hits],shieldMax,shieldLoss,afterLoss,support,attackerTop,tops:tops.size,sortie});
  expect(shieldMax).toBeLessThanOrEqual(49);
  expect(sortie).toBeGreaterThan(70);
  expect(tops.size).toBeGreaterThan(0);
  for(const key of ["0:archer","1:archer","1:shield","1:pike","1:sword"])
    expect(hits.get(key),key).toBeGreaterThan(0);
  expect(support).toBeGreaterThan(0);
  expect(afterLoss).toBeGreaterThan(0);
  if(officerLoss) expect(shields.find(u=>u.leader)?.hp).toBe(0);
  s.dispose();
});

it("retains legal highland-to-highland volleys",()=>{
  const scene=lineScenario("R4B");
  const input=withBattleRules({...scene,armies:[scene.armies[0],
    prototypeArmy("red",[["archer",10,956,445]])]},tacticsTrial);
  const s=new ScenarioBattle(input),b=s.battle, hit=[0,0];
  b.events.subscribe(e=>{
    if(e.type==="attackHit" && e.amount>0 && e.sourceId!==null) hit[b.store.require(e.sourceId).team]++;
  });
  while(b.tick<75&&b.acceptsCommands) s.advance();
  expect(Math.min(...hit)).toBeGreaterThan(0);
  expect(b.store.units.every(u=>b.terrain.elevation(u)===1)).toBe(true);
  s.dispose();
});

it("rebuilds one shared route on highland closure/reopening and deterministically completes the ascent",()=>{
  const blocker={x:770,y:560,width:160,height:12};
  const input={...withBattleRules(lineScenario("R4B"),tacticsTrial),commands:[
    {type:"testBlockers" as const, tick:0,obstacles:[blocker],expectedAccepted:true},
    {type:"testBlockers" as const, tick:18,obstacles:[],expectedAccepted:true},
    {type:"testBlockers" as const, tick:22,obstacles:[blocker],expectedAccepted:true},
    {type:"testBlockers" as const, tick:38,obstacles:[],expectedAccepted:true},
  ]};
  const run=()=>{
    const s=new ScenarioBattle(input),b=s.battle;
    const attackers=b.store.units.filter(u=>u.team===1), tops=new Set<number>();
    const path=[];
    let violations=0;
    while(b.tick<200 && b.acceptsCommands) {
      const old=attackers.map(u=>({x:u.x,y:u.y}));
      s.advance();
      for(const [i,u] of attackers.entries()) if(u.hp>0) {
        if(!b.terrain.canMove(old[i],u,u.stats.radius)) violations++;
        if(b.terrain.elevation(u)===1) tops.add(u.id);
      }
      if(b.tick%10===0) path.push(attackers.map(u=>[u.x,u.y,u.hp]));
    }
    const r={tops:tops.size,revision:b.terrain.navigation.revision,searches:b.terrain.navigation.searches,violations,path};
    s.dispose();
    return r;
  };
  const a=run();
  expect(run()).toEqual(a);
  expect(a.revision).toBe(4);
  expect(a.violations).toBe(0);
  expect(a.searches).toBeLessThan(25);
  expect(a.tops).toBeGreaterThan(0);
  console.info("GATE",{tops:a.tops,searches:a.searches,revision:a.revision});
});

it("revisions replace only test blockers, not the highland ramp sides",()=>{
  const b=new ArmyBattle(scenarioSetup(withBattleRules(lineScenario("R4"),tacticsTrial)));
  const ramp=b.terrain.highland!.ramps[0], r=b.store.units[0].stats.radius;
  const outside={x:ramp.x-r-3,y:ramp.y+12};
  const inside={x:ramp.entry.x,y:outside.y};
  const blocker={x:ramp.x+1,y:ramp.y+2,width:ramp.width-2,height:8};
  expect(b.terrain.canMove(outside,inside,r)).toBe(false);
  expect(b.changeTestBlockers([blocker])).toBe(true);
  expect(b.terrain.navigation.revision).toBe(1);
  expect(b.terrain.canMove({x:inside.x,y:ramp.y-25},inside,r)).toBe(false);
  expect(b.changeTestBlockers([])).toBe(true);
  expect(b.terrain.navigation.revision).toBe(2);
  expect(b.terrain.canMove({x:inside.x,y:ramp.y-25},inside,r)).toBe(true);
  expect(b.terrain.canMove(outside,inside,r)).toBe(false);
});

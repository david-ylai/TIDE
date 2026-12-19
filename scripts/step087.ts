import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step089Trial, step088Trial, step087Trial, step086Trial } from "../src/idlearmy/data/v43-tactics";

const tested=process.env.DISTRIBUTE ? step089Trial : process.env.RETARGET ? step088Trial : step087Trial;

function drill(kind:"shield"|"swordsman"|"spearman"|"cavalry"|"archer", count:number, configuration=tested, stalled=false) {
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration,
    armies:[prototypeArmy("blue",[[kind,15,220,700]]),
      prototypeArmy("red",[["shield",15,220,495],["shield",15,820,155]])]});
  const blue=b.store.units.filter(u=>u.team===0), red=b.store.units.filter(u=>u.team===1);
  const near=red.filter(u=>u.squad===red[0].squad), far=red.filter(u=>u.squad!==red[0].squad);
  for(const u of red) u.control={untilTick:2000,immuneUntilTick:0};
  let first=0, second=0, idle=0, longest=0, pursue=0, start=0;
  const planner=b.regimentalFormation, update=planner.update.bind(planner);
  // Inject a stale destination after the local enemy dies. Leave soldier AI,
  // collision, damage, the route planner and all controls running normally.
  if(stalled) planner.update=(...args)=>{
    update(...args);
    if(!start || b.tick-start>100) return;
    const c=planner.commands.get(blue[0].regimentId!)!;
    c.waiting=true; c.destination={...c.center}; c.targetSquad=undefined;
  };
  b.events.subscribe(e=>{
    if(e.type!=="damage" || e.amount<=0 || e.sourceId===null || e.targetId===null) return;
    if(blue.includes(b.store.units[e.sourceId])) {
      if(near.includes(b.store.units[e.targetId])) first ||= e.tick;
      else second ||= e.tick;
    }
  });
  while(b.acceptsCommands && b.tick<800 && !second) {
    b.step();
    assert(!b.fault && !b.events.diagnostics.failures);
    if(!start && first && b.tick>=first+10) {
      start=b.tick;
      for(const u of [...blue.slice(count),...near]) if(u.hp>0)b.store.hurt(u,u.hp,b.time);
    } else if(start) {
      const survivors=blue.slice(0,count);
      const away=survivors.every(u=>far.every(v=>Math.hypot(u.x-v.x,u.y-v.y)>b.terrain.attackRange(u)+v.stats.radius));
      if(away && kind!=="archer") assert(!second);
      const c=b.regimentalFormation.commands.get(blue[0].regimentId!)!;
      if(c.pursuit?.size)pursue++;
      idle=away && survivors.every(u=>!u.moving && u.attackAt<0) ? idle+1 : 0;
      longest=Math.max(longest,idle);
    }
  }
  assert(first>0 && start>first && second>start && second<600);
  return {first,start,second,longest,pursue};
}
for(const kind of ["shield","swordsman","spearman","archer","cavalry"] as const)
  for(const n of [2,3,15]) {
    const result=drill(kind,n);
    assert(result.longest<=15);
    if(n<=3) assert(result.pursue>0);
    console.log(kind,n,result);
  }

for(const count of [2,3,15]) {
  const before=drill("shield",count,step086Trial,true);
  const after=drill("shield",count,tested,true);
  assert(before.longest>=60 && before.pursue===0);
  assert(after.pursue>0 && after.longest<=(count<=3?7:15));
  assert(after.second<before.second);
  console.log("stalled",count,before,after);
}

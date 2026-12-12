import { it, expect } from "vitest";
import { entranceScenario } from "../src/idlearmy/data/entrance-scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { Soldier } from "../src/battle-core/domain";
import type { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { tacticsTrial } from "../src/idlearmy/battle/runtime";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { lineScenario } from "../src/idlearmy/data/c2-scenarios";

const gap=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const shot=(b:ArmyBattle,u:Soldier,v:Soldier,at:{x:number;y:number})=>
  v.hp>0 && v.team!==u.team && gap(at,v)<=b.terrain.attackRange({...u,...at})+v.stats.radius &&
  b.terrain.canArrowTravel(at,v);
function trace(latest:boolean) {
  const input=entranceScenario();
  const s=new ScenarioBattle(latest?withBattleRules(input,tacticsTrial):input),b=s.battle;
  const bows=b.store.units.filter(u=>u.kind==="archer");
  const rows=new Map(bows.map(u=>[u.id,{id:u.id,team:u.team,target:u.target,changes:0,lost:0,wait:0,max:0,
    direct:0,late:0,moves:0,last:0,samples:[] as number[][]}]));
  const above=b.terrain.highland!.height;
  b.events.subscribe(e=>{
    const r=rows.get(e.sourceId??-1);
    if(!r) return;
    if(e.type==="projectileLaunched")r.last=b.tick;
    if(e.type==="attackHit"&&e.amount>0&&b.tick>=160)r.late++;
  });
  while(b.acceptsCommands) {
    s.advance();
    for(const u of bows) {
      if(u.hp<=0)continue;
      const r=rows.get(u.id)!;
      if(r.target!==u.target) {
        if((b.store.get(r.target)?.hp??1)<=0)r.lost++;
        r.target=u.target;r.changes++;
      }
      if(Math.hypot(u.x-u.prevX,u.y-u.prevY)>.1)r.moves++;
      if(b.tick%5===0&&u.attackAt<0&&u.cooldown<=b.time&&u.target<0) {
        const enemies=b.store.units.filter(v=>v.hp>0&&v.team!==u.team);
        const has=enemies.some(v=>shot(b,u,v,u));
        if(has)r.direct++;
        const witness=[-96,-48,0,48,96].flatMap(dx=>[-96,-48,0,48,96].map(dy=>({x:u.x+dx,y:u.y+dy})))
          .find(p=>b.terrain.elevation(p)===(u.garrison?above:0)&&b.terrain.canMove(u,p,u.stats.radius)&&
            enemies.some(v=>shot(b,u,v,p)));
        r.wait=witness?r.wait+5:0;
        r.max=Math.max(r.max,r.wait);
        if(witness && r.wait>=40 && b.tick%40===0)r.samples.push([b.tick,Math.round(u.x),Math.round(u.y),
          Math.round(witness.x),Math.round(witness.y),enemies.length,r.last]);
      }
    }
  }
  console.info("ARCHERS",latest,b.tick,b.result?.reason,JSON.stringify([...rows.values()]));
  s.dispose();
  return {tick:b.tick,rows:[...rows.values()]};
}
it("records legal shot and relocation witnesses through the entrance fight",()=>{
  const before=trace(false), r=trace(true);
  expect(r.tick).toBeGreaterThan(160);
  expect(r.rows.filter(x=>x.late>0).length).toBeGreaterThan(0);
  expect(Math.max(...r.rows.map(x=>x.max))).toBeLessThan(Math.max(...before.rows.map(x=>x.max)));
},20000);

it("ground archers move to a reachable firing line for the surviving second wave",()=>{
  const arena=lineScenario("R4B"), targets=prototypeArmy("red",[
    ["infantry",10,822,654], ["infantry",10,1160,421],
  ]);
  const input=withBattleRules({...arena,armies:[
    prototypeArmy("blue",[["archer",20,827,810]]),{...targets,holds:{"line-0":55,"line-1":55}},
  ]},tacticsTrial);
  const s=new ScenarioBattle(input),b=s.battle;
  const bows=b.store.units.filter(u=>u.team===0),adjacent=b.store.units.filter(u=>u.squad===1);
  let cleared=0,next=0,moved=0,illegal=0;
  b.events.subscribe(e=>{
    if(e.type==="attackHit"&&e.amount>0&&e.targetId!==null&&cleared && b.store.require(e.targetId).squad===2)
      next||=b.tick;
  });
  while(b.acceptsCommands && b.tick<1500) {
    s.advance();
    if(adjacent.every(u=>u.hp<=0))cleared||=b.tick;
    for(const u of bows)if(u.hp>0) {
      if(b.terrain.elevation(u)!==0)illegal++;
      if(cleared&&!next && gap(u,{x:u.prevX,y:u.prevY})>.1)moved++;
    }
  }
  console.info("SECOND-WAVE",{cleared,next,moved,illegal,reason:b.result?.reason});
  expect(cleared).toBeGreaterThan(0);
  expect(next).toBeGreaterThan(cleared);
  expect(moved).toBeGreaterThan(0);
  expect(illegal).toBe(0);
  s.dispose();
},20000);

import { expect,it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { tacticsComparisons,tacticsScenario,type TacticsCase } from "../src/idlearmy/data/tactical-review-scenarios";
import { segmentDistance } from "../src/battle-core/contact-space";

function run(key:TacticsCase,other:boolean) {
  const input=tacticsScenario(key,other), s=new ScenarioBattle(input),b=s.battle;
  const form=b.store.units.map(u=>u.squad);
  const figures=Array.from({length:12},()=>({hit:0,taken:0,first:0,support:0,charged:0,alive:0,archerHit:0}));
  const roles=new Set<string>(), claimed=new Set<string>();
  const start=b.store.units.map(u=>({x:u.x,y:u.y})), touch=new Map<number,number>();
  let duplicate=0,invalid=0,cross=0,clear=0,formationOverlap=0;
  b.events.subscribe(e=>{
    const u=e.sourceId===null?undefined:b.store.get(e.sourceId);
    const v=e.targetId===null?undefined:b.store.get(e.targetId);
    if(e.type==="chargeImpact"&&u)figures[u.squad].charged++;
    if(e.type==="attackHit"&&u&&v&&e.amount>0) {
      const key=[u.id,e.attackId,v.id].join("/");
      if(claimed.has(key))duplicate++;
      claimed.add(key);
      roles.add([u.team,u.meleeStyle??u.kind].join(":"));
      figures[u.squad].first ||= b.tick;
      figures[u.squad].hit+=e.amount;
      if(v.kind==="archer")figures[u.squad].archerHit+=e.amount;
      if(!touch.has(u.squad))touch.set(u.squad,v.squad);
      else if(u.kind!=="archer" && touch.get(u.squad)!==v.squad)cross++;
      if(u.kind==="spearman"&& b.store.units.some(w=>w.hp>0 && w.team===u.team &&
        w.meleeStyle==="shield" && segmentDistance(u,v,w)<w.stats.radius+2 &&
        Math.hypot(w.x-u.x,w.y-u.y)<Math.hypot(v.x-u.x,v.y-u.y)))figures[u.squad].support++;
    }
    if(e.type==="damage"&&v)figures[v.squad].taken+=e.amount;
  });
  while(b.acceptsCommands && b.tick<850) {
    s.advance();
    for(const u of b.store.units) if(u.hp>0) {
      if(!b.terrain.isFree(u,u.stats.radius)||u.squad!==form[u.id])invalid++;
      if((start[u.id].y-u.y)*(u.team===0?1:-1)>210)clear++;
    }
    if(b.tick%10===0) {
      const live=b.store.units.filter(u=>u.hp>0);
      for(const u of live) for(const v of live)
        if(u.id<v.id&&u.squad!==v.squad&&u.team===v.team&&Math.hypot(u.x-v.x,u.y-v.y)<u.stats.radius)formationOverlap++;
    }
  }
  for(const u of b.store.units)if(u.hp>0)figures[u.squad].alive++;
  const result={key,other,tick:b.tick,reason:b.result?.reason,power:b.powers,roles:roles.size,figures,cross,clear,
    formationOverlap,duplicate,invalid,firstContacts:[...touch]};
  console.info("TACTIC",JSON.stringify(result));
  s.dispose();
  return result;
}
it.each(Object.keys(tacticsComparisons) as TacticsCase[])("changes real engagement through deployment only: %s",key=>{
  const before=tacticsScenario(key,false),after=tacticsScenario(key,true);
  expect(before.armies[1]).toEqual(after.armies[1]);
  expect(before.armies[0].progress).toEqual(after.armies[0].progress);
  expect(before.scene).toEqual(after.scene);
  expect([before.rulesVersion,before.seed]).toEqual([after.rulesVersion,after.seed]);
  const a=run(key,false),b=run(key,true);
  expect(a.duplicate+b.duplicate+a.invalid+b.invalid).toBe(0);
  expect(Math.max(a.roles,b.roles)).toBe(10);
  expect(a.figures).not.toEqual(b.figures);
  if(key==="screen")expect(a.figures[1].support).toBeGreaterThan(0);
  if(key==="cavalry"){
    // In the six-regiment fight, enemy cavalry can intercept the outside
    // route. K3, not this symmetric screen, exercises unblocked bow access.
    expect(b.figures[4].first).toBeLessThan(a.figures[4].first);
    expect(b.figures[4].charged+b.figures[5].charged).toBeGreaterThan(a.figures[4].charged+a.figures[5].charged);
  }
  if(key==="concentration")expect(a.cross+b.cross).toBeGreaterThan(0);
},30000);

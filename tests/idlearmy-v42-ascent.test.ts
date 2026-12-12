import { it, expect } from "vitest";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { archerScenario } from "../src/idlearmy/data/c2-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { rampArchers } from "../src/idlearmy/battle/runtime";

function assault(mode: "normal"|"navigation"|"endurance", latest: boolean) {
  const scene=archerScenario("R4");
  const setup=scenarioSetup(latest?withBattleRules(scene,rampArchers):scene);
  const b=new ArmyBattle({...setup, policies:{...setup.policies,unitProfile(...args){
    const p=setup.policies.unitProfile(...args);
    if(mode==="normal")return p;
    return {...p,stats:{...p.stats,hp:p.stats.hp*100,damage:mode==="navigation"?0:p.stats.damage}};
  }}});
  const units=b.store.units.filter(u=>u.team===1);
  const h=b.terrain.highland!, ramp=h.ramps[0];
  const rows=units.map(u=>({id:u.id,entry:0,top:0,engage:0,wait:0,stall:0,peak:0,path:[] as number[][]}));
  let firstHit=0,walls=0,jumps=0,firstRoute:unknown,hitCount=0;
  const unsubscribe=b.events.subscribe(e=>{
    if(e.type==="attackHit"&&e.amount>0&&e.sourceId!==null&&b.store.get(e.sourceId)?.team===1){
      firstHit||=b.tick;hitCount++;
    }
  });
  while(b.tick<800&&b.acceptsCommands){
    const old=units.map(u=>({x:u.x,y:u.y}));
    b.step();
    firstRoute??=b.terrain.navigation.debugRoutes()[0];
    units.forEach((u,i)=>{
      if(u.hp<=0)return;
      const r=rows[i],p=old[i],height=b.terrain.elevation(u);
      if(!b.terrain.canMove(p,u,u.stats.radius))walls++;
      if(Math.abs(height-b.terrain.elevation(p))>.16)jumps++;
      if(height>0&&u.x>=ramp.x&&u.x<=ramp.x+ramp.width)r.entry||=b.tick;
      if(height===h.height) r.top||=b.tick;
      if(u.attackAt>=0) r.engage||=b.tick;
      if(!r.top&&Math.hypot(p.x-u.x,p.y-u.y)<.1){r.wait++;r.stall++;r.peak=Math.max(r.stall,r.peak);}else r.stall=0;
      if(b.tick%40===1)r.path.push([b.tick,Math.round(u.x),Math.round(u.y),+height.toFixed(2)]);
    });
    if(mode==="navigation"&&rows.every(r=>r.top)&&rows.some(r=>r.engage))break;
    if(mode==="endurance"&&hitCount>=10)break;
  }
  const summary={mode,latest,tick:b.tick,walls,jumps,firstHit,hitCount,
    climbed:rows.filter(r=>r.top).length,dead:units.filter(u=>u.hp<=0).length,firstRoute};
  console.info("ASCENT",JSON.stringify(summary),JSON.stringify(rows));
  unsubscribe();
  return summary;
}
it("separates route failure from losses",()=>{
  for(const mode of ["navigation","normal","endurance"] as const){
    if(mode!=="endurance")assault(mode,false);
    const r=assault(mode,true);
    expect(r.walls+r.jumps).toBe(0);
    if(mode==="navigation")expect(r.climbed).toBe(21);
    if(mode==="endurance")expect(r.hitCount).toBeGreaterThanOrEqual(10);
  }
},30000);

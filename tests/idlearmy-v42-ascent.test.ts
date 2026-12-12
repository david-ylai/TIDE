import { it, expect } from "vitest";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { archerScenario, lineScenario } from "../src/idlearmy/data/c2-scenarios";
import { terrainMarchTrial } from "../src/idlearmy/battle/runtime";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";

function assault(mode: "normal"|"navigation"|"endurance", latest: boolean, key: "R4"|"R4B", unified=false) {
  const input=latest?lineScenario(key):archerScenario("R4");
  const setup=scenarioSetup(unified?withBattleRules(input,terrainMarchTrial):input);
  const b=new ArmyBattle({...setup, policies:{...setup.policies,unitProfile(...args){
    const p=setup.policies.unitProfile(...args);
    if(mode==="normal")return p;
    return {...p,stats:{...p.stats,hp:p.stats.hp*100,damage:mode==="navigation"?0:p.stats.damage}};
  }}});
  const units=b.store.units.filter(u=>u.team===1);
  const h=b.terrain.highland!, ramp=h.ramps[0];
  const rows=units.map(u=>({id:u.id,entry:0,top:0,engage:0,wait:0,stall:0,peak:0,path:[] as number[][]}));
  let firstHit=0,walls=0,jumps=0,firstRoute:unknown,hitCount=0;
  const march: number[][] = [];
  let walked = 0, reversals = 0, centerDistance = 0;
  const center=()=>{const alive=units.filter(u=>u.hp>0);
    return alive.length ? alive.reduce((p,u)=>({x:p.x+u.x/alive.length,y:p.y+u.y/alive.length}),{x:0,y:0}) : undefined;};
  let lastCenter=center();
  const previous = units.map(() => ({ x:0, y:0 }));
  const unsubscribe=b.events.subscribe(e=>{
    if(e.type==="attackHit"&&e.amount>0&&e.sourceId!==null&&b.store.get(e.sourceId)?.team===1){
      firstHit||=b.tick;hitCount++;
    }
  });
  while(b.tick<800&&b.acceptsCommands){
    const old=units.map(u=>({x:u.x,y:u.y}));
    b.step();
    const centroid=center();
    if(lastCenter&&centroid) centerDistance+=Math.hypot(centroid.x-lastCenter.x,centroid.y-lastCenter.y);
    lastCenter=centroid;
    firstRoute??=b.terrain.navigation.debugRoutes()[0];
    units.forEach((u,i)=>{
      if(u.hp<=0)return;
      const r=rows[i],p=old[i],height=b.terrain.elevation(u);
      const dx=u.x-p.x,dy=u.y-p.y;
      walked += Math.hypot(dx,dy);
      if(dx*previous[i].x+dy*previous[i].y<-.16) reversals++;
      previous[i]={x:dx,y:dy};
      if(!b.terrain.canMove(p,u,u.stats.radius))walls++;
      if(Math.abs(height-b.terrain.elevation(p))>.16)jumps++;
      if(height>0&&u.x>=ramp.x&&u.x<=ramp.x+ramp.width)r.entry||=b.tick;
      if(height===h.height) r.top||=b.tick;
      if(u.attackAt>=0) r.engage||=b.tick;
      if(!r.top&&Math.hypot(p.x-u.x,p.y-u.y)<.1){r.wait++;r.stall++;r.peak=Math.max(r.stall,r.peak);}else r.stall=0;
      if(b.tick%40===1)r.path.push([b.tick,Math.round(u.x),Math.round(u.y),+height.toFixed(2)]);
    });
    if (b.tick % 20 === 1) {
      const alive = units.filter(u => u.hp > 0);
      if (alive.length) march.push([b.tick,
        Math.round(alive.reduce((n,u)=>n+u.x,0)/alive.length),
        Math.round(alive.reduce((n,u)=>n+u.y,0)/alive.length),
        Math.round(Math.max(...alive.map(u=>u.x))-Math.min(...alive.map(u=>u.x))),
        Math.round(Math.max(...alive.map(u=>u.y))-Math.min(...alive.map(u=>u.y))),
        new Set(alive.map(u=>u.movementIntent)).size,
        +Math.atan2(alive.reduce((n,u)=>n+Math.sin(u.heading),0),alive.reduce((n,u)=>n+Math.cos(u.heading),0)).toFixed(2)]);
    }
    if(mode==="navigation"&&rows.every(r=>r.top)&&rows.some(r=>r.engage))break;
    if(mode==="endurance"&&hitCount>=10)break;
  }
  const summary={mode,key,latest,unified,tick:b.tick,walls,jumps,firstHit,hitCount,
    climbed:rows.filter(r=>r.top).length,dead:units.filter(u=>u.hp<=0).length,firstRoute,
    searches:b.terrain.navigation.searches,walked:Math.round(walked),centerDistance:Math.round(centerDistance),reversals,march};
  console.info("ASCENT",JSON.stringify(summary),JSON.stringify(rows));
  unsubscribe();
  return summary;
}
it.each(["R4","R4B"] as const)("%s separates route failure from losses",key=>{
  for(const mode of ["navigation","normal","endurance"] as const){
    if(key==="R4"&&mode!=="endurance")assault(mode,false,key);
    const old=assault(mode,true,key);
    const r=assault(mode,true,key,true);
    expect(r.walls+r.jumps).toBe(0);
    if(key==="R4B"&& mode==="normal")expect(r.hitCount).toBeGreaterThan(0);
    if(mode==="navigation"){
      expect(r.climbed).toBe(21);
      expect(r.tick).toBeLessThan(old.tick);
      expect(r.walked).toBeLessThan(old.walked);
      expect(r.searches).toBeLessThanOrEqual(2);
    }
    if(mode==="endurance")expect(r.hitCount).toBeGreaterThanOrEqual(10);
  }
},30000);

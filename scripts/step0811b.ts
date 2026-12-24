import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FrontSpace,WindowClaims } from "../src/battle-core/front-space";
import { bodyPathClear } from "../src/battle-core/contact-space";
import { attackWindows,reachWindow } from "../src/battle-core/frontage-windows";
import type { Point,Soldier } from "../src/battle-core/domain";
import { stressBattle } from "./soldier-stress";

const b=stressBattle(100),index=b.index,terrain=b.terrain;
const ids=(units:Soldier[])=>units.map(u=>u.id).sort((x,y)=>x-y);
let probes=0;
for(const tick of [0,35,80]){
  while(b.tick<tick)b.step();
  const space=new FrontSpace(index);
  for(const u of b.store.units.filter(u=>u.hp>0).slice(0,32)){
    for(const r of [0,5,12,12.001,24,24.001,48,48.001,82]){
      for(const x of [u.x,Math.floor(u.x/16)*16,u.x+u.stats.radius+r]){
        for(const team of [0,1] as const){
          assert.deepEqual(ids(space.nearby(x,u.y,r,team)),ids(index.nearby(x,u.y,r,team)));
          probes++;
        }
      }
      const to={x:u.x+r,y:u.y-r/2};
      for(const free of [true,false])
        assert.equal(bodyPathClear(u,to,space,free),bodyPathClear(u,to,index,free));
    }
  }
  const foes=b.store.units.filter(u=>u.hp>0 && u.team===1);
  const friends=b.store.units.filter(u=>u.hp>0 && u.team===0);
  const soft=.92,forward={x:0,y:-1},accept=()=>true;
  const windows=attackWindows(5,20,foes,forward,accept,terrain,space,soft);
  assert.deepEqual(windows,attackWindows(5,20,foes,forward,accept,terrain,index,soft));
  const claims:{point:Point;radius:number}[]=[];
  const checks=new WindowClaims(claims,soft);
  for(const u of friends.slice(0,20)){
    const a=reachWindow(u,windows,claims,terrain,index,accept,soft);
    const c=reachWindow(u,windows,claims,terrain,space,accept,soft,undefined,false,82,checks);
    assert.deepEqual(c,a);
    if(c)claims.push({point:c.space,radius:terrain.friendlyRadius(u)});
  }
}
const reservations:{point:Point;radius:number}[]=[];
const checks=new WindowClaims(reservations,1);
const p={x:0,y:0};
assert(!checks.blocked(p,4));
reservations.push({point:{x:8.3,y:0},radius:4});
assert(!checks.blocked(p,4));
assert(checks.blocked(p,5));
assert(!checks.blocked(p,3));
reservations.push({point:p,radius:1});
assert(checks.blocked(p,3));
assert(!new WindowClaims([],1).blocked(p,3));
console.log({probes});

if(process.argv.length>2){
  assert.equal(process.argv.length,4);
  const rows=(path:string)=>readFileSync(path,"utf8").trim().split("\n").map(line=>{
    const {n,hash,report,all}=JSON.parse(line);
    assert.match(hash,/^[0-9a-f]{64}$/);
    assert.equal(all.ticks,120);
    return {n,hash,report,searches:all.searches,moves:all.moveStepCalls};
  });
  const baseline=rows(process.argv[2]);
  assert.deepEqual(baseline.map(r=>r.n),[50,100,200,300,500,1000]);
  assert.deepEqual(rows(process.argv[3]),baseline);
  console.log("Six stress runs match 08.11-A");
}

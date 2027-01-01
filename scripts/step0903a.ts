import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0902StableTrial as config } from "../src/idlearmy/data/v43-tactics";
import type { Point, Soldier } from "../src/battle-core/domain";
import { segmentDistance } from "../src/battle-core/contact-space";

type Order="normal"|"reverse"|"first"|"movementOnly"|"indexOnly"|"collisionOnly";
type Probe={end:Point;blocker?:number;neighbour?:Point};
const point=(u:Point)=>({x:u.x,y:u.y});
const distance=(p:Point,q:Point)=>Math.hypot(p.x-q.x,p.y-q.y);

// Diagnostic only. Keep IDs, store lookups and initial positions unchanged.
// Intercept the existing narrow-phase predicate, never write a soldier's position.
function run(n:number,order:Order,override?:Point,freeze=false,steps=1,freezeRange=false){
  const b=stressBattle(n,config), original=b.store.units;
  const reversed=Object.freeze([...original].reverse());
  const focus=b.store.require(91),friend=b.store.require(85);
  const origin=point(focus),probes:Probe[]=[];
  const stride=focus.stats.radius*config.rules.rangedLine!.approachRadii;
  const clearance=(b.terrain.friendlyRadius(focus)+b.terrain.friendlyRadius(friend))*config.rules.balance.softCollision;
  assert(focus.kind==="archer" && focus.squad===friend.squad);
  const first=Object.freeze([focus,...original.filter(u=>u!==focus)]);
  const enumerate=(value:readonly Soldier[])=>Object.defineProperty(b.store,"units",{value,configurable:true});
  if(order==="first") enumerate(first);
  if(order==="reverse" || order==="indexOnly") enumerate(reversed);
  const raw=b.index.someBody.bind(b.index);
  let moving=false;
  let snapshot:Point[]=[];
  const nearby=b.index.nearby.bind(b.index);
  const archer=original[88],rider=original[n+103];
  assert(archer.kind==="archer" && rider.kind==="cavalry");
  const readings:number[]=[];
  b.index.nearby=(x,y,r,team,output)=>{
    const candidates=nearby(x,y,r,team,output);
    if(moving && b.tick===4 && x===archer.x && y===archer.y &&
        r===b.terrain.attackRange(archer) && candidates.includes(rider)){
      readings.push(distance(archer,rider)-r-rider.stats.radius);
      if(freezeRange) return candidates.map(v=>v===rider?{...v,...snapshot[v.id]}:v);
    }
    return candidates;
  };
  b.index.someBody=(x,y,r,test)=>{
    if(!moving) return raw(x,y,r,test);
    // bodyPathClear uses the segment midpoint and half its length plus radius.
    const arm=stride/2;
    const watch=b.tick===1 && Math.abs(r-arm-focus.stats.radius)<1e-7 &&
      Math.abs(distance({x,y},origin)-arm)<1e-7;
    const probe:Probe={end:{x:2*x-origin.x,y:2*y-origin.y}};
    if(watch) probes.push(probe);
    return raw(x,y,r,u=>{
      const replacement=watch && probes.length===4 && u.id===friend.id ? override : undefined;
      const coords=replacement??(freeze?snapshot[u.id]:undefined);
      const candidate=coords?{...u,...coords}:u;
      if(watch && u.id===friend.id) probe.neighbour=point(candidate);
      const hit=test(candidate);
      if(watch && hit) probe.blocker=u.id;
      return hit;
    });
  };
  const frames:number[][][]=[], settled:number[][][]=[];
  const capture=()=>original.map(u=>[u.x,u.y,u.target,u.attackAt,u.hp,u.heading]);
  for(let i=0;i<steps;i++) b.step(false,{
    begin(phase){
      if(phase==="spatial" && order==="indexOnly") enumerate(reversed);
      moving=phase==="movement";
      if(moving){
        if(order==="movementOnly") enumerate(reversed);
        if(order==="indexOnly") enumerate(original);
        if(freeze) snapshot=original.map(point);
      }
      if(phase==="collision"){
        frames.push(capture());
        if(order==="collisionOnly") enumerate(reversed);
        if(order==="movementOnly") enumerate(original);
      }
      if(phase==="motion"){
        settled.push(capture());
        if(order==="collisionOnly") enumerate(original);
      }
    },end(){}
  });
  assert(!b.fault && !b.events.diagnostics.failures && frames.length===steps);
  return {probes,frames,settled,readings,clearance,origin};
}
function differences(a:number[][],b:number[][]){
  return a.flatMap((row,i)=>row.some((v,j)=>v!==b[i][j])?[i]:[]);
}
for(const n of [125,250]){
  const normal=run(n,"normal"),reverse=run(n,"reverse");
  const oldPos=reverse.probes[3].neighbour!,newPos=normal.probes[3].neighbour!;
  const state=(r:ReturnType<typeof run>)=>r.frames[0][91];
  const ids=differences(normal.frames[0],reverse.frames[0]);
  console.log(JSON.stringify({size:2*n,ids,normal:normal.probes,reverse:reverse.probes}));
  assert.equal(ids.length,8);
  assert.equal(reverse.probes.length,7);
  assert.deepEqual(normal.probes.map(p=>p.end),reverse.probes.slice(0,4).map(p=>p.end));
  assert.equal(reverse.probes[3].blocker,85);
  assert.equal(normal.probes[3].blocker,undefined);
  const gap=(p:Point)=>segmentDistance(normal.origin,normal.probes[3].end,p);
  assert(gap(oldPos)<normal.clearance && gap(newPos)>normal.clearance);
  assert.notDeepEqual(state(normal),state(reverse));
  for(const order of ["first","movementOnly","indexOnly"] as const){
    const trial=run(n,order);
    console.log(order,state(trial),differences(normal.frames[0],trial.frames[0]));
    assert.deepEqual(differences(normal.frames[0],trial.frames[0]),
      order==="first"?[91]:order==="indexOnly"?[]:ids);
    assert.deepEqual(state(trial),state(order==="indexOnly"?normal:reverse));
  }
  assert.deepEqual(state(run(n,"normal",oldPos)),state(reverse));
  assert.deepEqual(state(run(n,"reverse",newPos)),state(normal));
  console.log({clearance:normal.clearance,oldGap:gap(oldPos),newGap:gap(newPos)});
  for(const freeze of [false,true]){
    const a=run(n,"normal",undefined,freeze,20);
    for(const mode of ["reverse","movementOnly","collisionOnly"] as const){
      const b=run(n,mode,undefined,freeze,20);
      if(freeze && mode==="reverse"){
        const c=run(n,mode,undefined,true,4,true);
        const targets=[a,b,c].map(t=>t.frames[3][88][2]);
        assert(a.readings.length===1 && a.readings[0]>0);
        assert(b.readings.length===1 && b.readings[0]<0);
        assert.deepEqual(c.readings,b.readings);
        assert.deepEqual(targets,[-1,n+103,-1]);
        console.log(JSON.stringify({size:2*n,rangeMargins:[a.readings[0],b.readings[0]],targets}));
      }
      const delta=a.frames.map((frame,i)=>differences(frame,b.frames[i]));
      const resolved=a.settled.map((frame,i)=>differences(frame,b.settled[i]));
      const first=delta.findIndex(ids=>ids.length);
      const post=resolved.findIndex(ids=>ids.length);
      assert.equal(first,mode==="collisionOnly"?-1:freeze?3:0);
      assert.equal(post,first);
      console.log(JSON.stringify({size:2*n,freeze,mode,
        firstMovement:first<0?null:first+1,firstAfterCollision:post<0?null:post+1,
        ids:delta[first],tick20:delta[19].length}));
    }
  }
}

import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0903AttackTrial as config } from "../src/idlearmy/data/v43-tactics";
type Order="normal"|"collisionOnly"|"combatOnly"|"reverse"|"movementOnly";
function run(n:number,order:Order){
  const b=stressBattle(n,config), original=b.store.units;
  const reversed=Object.freeze([...original].reverse());
  const enumerate=(value:readonly typeof original[number][])=>Object.defineProperty(b.store,"units",{value,configurable:true});
  if(order==="reverse") enumerate(reversed);
  const frames:number[][][]=[], settled:number[][][]=[], afterCombat:number[][][]=[];
  const lastSlot:number[]=[];
  b.combat.observeAttackStart=(u,v)=>{
    if(n===250 && b.tick===9 && v.id===103) lastSlot.push(u.id);
  };
  const capture=()=>original.map(u=>[u.x,u.y,u.target,u.attackAt,u.hp,u.heading,u.attackTarget,u.cooldown]);
  for(let i=0;i<100;i++) b.step(false,{
    begin(phase){
      if(order==="combatOnly" && phase==="combat") enumerate(reversed);
      if(phase==="result" && afterCombat.length<frames.length) afterCombat.push(capture());
      if(order==="combatOnly" && phase==="result") enumerate(original);
      if(phase==="movement" && order==="movementOnly") enumerate(reversed);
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
  assert(!b.fault && !b.events.diagnostics.failures && frames.length===100);
  if(n===250) assert.deepEqual(lastSlot,[346]);
  return {frames,settled,afterCombat};
}
for(const n of [125,250]){
  const a=run(n,"normal");
  assert.deepEqual(a.frames[0][91].slice(0,2),[410,670]);
  assert.equal(a.frames[3][88][2],-1);
  assert(a.frames.some(frame=>frame.some(row=>row[3]>=0)));
  const fullReverse=run(n,"reverse");
  for(const mode of ["movementOnly","reverse","combatOnly","collisionOnly"] as const){
    const b=mode==="reverse"?fullReverse:run(n,mode);
    for(const key of ["frames","settled","afterCombat"] as const){
      const delta=a[key].map((frame,i)=>frame.flatMap((row,id)=>row.some((v,j)=>v!==b[key][i][id][j])?[id]:[]));
      const first=delta.findIndex(ids=>ids.length);
      console.log(JSON.stringify({size:n*2,mode,key,first:first<0?null:first+1,
        ids:delta[first],tick20:delta[19].length,tick100:delta[99].length}));
      assert.equal(b[key].length,100);
      if(mode==="movementOnly" || mode==="combatOnly") assert.equal(first,-1);
      else {
        assert(first===-1 || first>=20);
        if(mode==="collisionOnly" && first>=0) assert.deepEqual(b[key][first],fullReverse[key][first]);
      }
    }
  }
}

// Two lethal regular strikes due together must both resolve.
for(const reverse of [false,true]){
  const b=stressBattle(125,config);
  const a=b.store.require(25),z=b.store.require(150);
  for(const u of b.store.units) u.cooldown=10;
  for(const [u,v] of [[a,z],[z,a]]){
    u.hp=1;
    u.x=500;
    u.y=u===a?550:558;
    u.attackTarget=u.target=v.id;
    u.attackAt=.05;
  }
  if(reverse) Object.defineProperty(b.store,"units",{value:[...b.store.units].reverse()});
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  assert.deepEqual([a.hp,z.hp],[0,0]);
}

// Both archers prefer the near target. If a single reservation covers it,
// the second archer should acquire the farther target without a lost tick.
for(const reverse of [false,true]) for(const hp of [1,24]){
  const b=stressBattle(125,config);
  const [a,z,v,w]=[76,81,201,206].map(i=>b.store.require(i));
  for(const u of b.store.units){u.cooldown=10;u.x=60;u.y=600;}
  for(const [j,u] of [a,z,v,w].entries()){
    u.x=500+j%2*12;
    u.y=j<2?550:450;
    if(j<2){u.target=v.id;u.cooldown=0;}
  }
  w.y=380;
  v.hp=hp;
  if(reverse) Object.defineProperty(b.store,"units",{value:[...b.store.units].reverse()});
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  assert.deepEqual([a.attackTarget,z.attackTarget],[v.id,hp===1?w.id:v.id]);
  assert(a.attackAt>0 && z.attackAt===a.attackAt);
}

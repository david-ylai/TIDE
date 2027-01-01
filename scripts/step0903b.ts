import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0903SnapshotTrial as config } from "../src/idlearmy/data/v43-tactics";
type Order="normal"|"combatOnly"|"reverse"|"movementOnly";
function run(n:number,order:Order){
  const b=stressBattle(n,config), original=b.store.units;
  const reversed=Object.freeze([...original].reverse());
  const enumerate=(value:readonly typeof original[number][])=>Object.defineProperty(b.store,"units",{value,configurable:true});
  if(order==="reverse") enumerate(reversed);
  const frames:number[][][]=[], settled:number[][][]=[], afterCombat:number[][][]=[];
  const capture=()=>original.map(u=>[u.x,u.y,u.target,u.attackAt,u.hp,u.heading]);
  for(let i=0;i<100;i++) b.step(false,{
    begin(phase){
      if(order==="combatOnly" && phase==="combat") enumerate(reversed);
      if(phase==="result" && afterCombat.length<frames.length) afterCombat.push(capture());
      if(order==="combatOnly" && phase==="result") enumerate(original);
      if(phase==="movement" && order==="movementOnly") enumerate(reversed);
      if(phase==="collision"){
        frames.push(capture());
        if(order==="movementOnly") enumerate(original);
      }
      if(phase==="motion") settled.push(capture());
    },end(){}
  });
  assert(!b.fault && !b.events.diagnostics.failures && frames.length===100);
  return {frames,settled,afterCombat};
}
for(const n of [125,250]){
  const a=run(n,"normal");
  assert.deepEqual(a.frames[0][91].slice(0,2),[410,670]);
  assert.equal(a.frames[3][88][2],-1);
  assert(a.frames.some(frame=>frame.some(row=>row[3]>=0)));
  const fullReverse=run(n,"reverse");
  for(const mode of ["movementOnly","reverse","combatOnly"] as const){
    const b=mode==="reverse"?fullReverse:run(n,mode);
    for(const key of ["frames","settled","afterCombat"] as const){
      const delta=a[key].map((frame,i)=>frame.flatMap((row,id)=>row.some((v,j)=>v!==b[key][i][id][j])?[id]:[]));
      const first=delta.findIndex(ids=>ids.length);
      console.log(JSON.stringify({size:n*2,mode,key,first:first<0?null:first+1,
        ids:delta[first],tick20:delta[19].length,tick100:delta[99].length}));
      assert.equal(b[key].length,100);
      if(mode==="movementOnly") assert.equal(first,-1);
      if(mode==="combatOnly"){
        // Compare the first mismatch directly, without assuming later divergence is identical.
        assert(first>=0);
        assert.deepEqual(b[key][first],fullReverse[key][first]);
        assert.deepEqual(a[key].slice(0,first),fullReverse[key].slice(0,first));
      }
    }
  }
}

// Store, tree and claim counts share the old lock until the batch completes.
{
  const {store,index}=stressBattle(125,config);
  const [first,second]=store.units;
  const enemy=store.require(125);
  const x=first.x;
  index.prepareTargetClaims(store.units);
  assert.equal(index.targetClaims(enemy.id),0);
  for(const actor of index.movementActors([first,second])){
    if(actor===first){
      actor.x+=20;
      index.changeTarget(actor,enemy.id);
    }else{
      assert.equal(store.require(first.id).x,x);
      assert.equal(first.target,-1);
      assert.equal(index.targetClaims(enemy.id),0);
      assert(index.nearby(x,first.y,1,first.team).includes(first));
    }
  }
  assert.equal(first.x,x+20);
  assert.equal(first.target,enemy.id);
  assert.equal(index.targetClaims(enemy.id),1);
  for(const actor of index.movementActors([first,second])){
    actor.x+=10;
    index.changeTarget(actor,-1);
    break;
  }
  assert.equal(first.x,x+20);
  assert.equal(first.target,enemy.id);
  index.changeTarget(first,-1);
  assert.equal(index.targetClaims(enemy.id),0);
}

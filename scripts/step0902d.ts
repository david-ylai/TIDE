import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { fixedBattle, fixedDeployments } from "./step08-scenes";
import { step0902StableTrial as config } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";

assert.equal(sandboxConfiguration(config.version,config.rulesVersion).configuration,config);
function run(key:string,reverse=false){
  const [scene,seed]=key.split(":");
  const b=key.startsWith("mixed")?stressBattle(Number(key.slice(5))/2,config):fixedBattle(scene,seed?Number(seed):scene.startsWith("G")?43:0,config);
  const units=b.store.units;
  if(reverse) Object.defineProperty(b.store,"units",{value:Object.freeze([...units].reverse())});
  let march=0,backward=0,brace=0,thrust=0,missed=0,blocks=0,shots=0,blocked=0,impacts=0;
  const hits=new Map<number,number>();
  let aimed=0;
  b.events.subscribe(e=>{
    if(e.type==="chargeBlocked") blocks++;
    if(e.type==="chargeImpact") impacts++;
    if(e.type==="damage" && e.observation?.source.kind==="spearman"){
      const {source,target}=e.observation;
      if(source.x!==target.x || source.y!==target.y)
        hits.set(source.id,Math.atan2(target.x-source.x,source.y-target.y));
    }
    if(e.type!=="attackStarted" || e.sourceId===null) return;
    const u=b.store.require(e.sourceId);
    if(u.kind!=="archer") return;
    assert(e.targetId!==null);
    const v=b.store.require(e.targetId);
    assert(v.team!==u.team && v.hp>0 && b.terrain.canAttack(u,v,true) &&
      Math.hypot(u.x-v.x,u.y-v.y)<=b.terrain.attackRange(u)+v.stats.radius);
    shots++;
  });
  while(b.acceptsCommands && b.tick<2400){
    hits.clear();
    b.step();
    for(const u of units){
      if(u.hp<=0 || (u.control?.untilTick??0)>b.tick) continue;
      if(u.kind==="archer" && u.attackAt<0 && !u.moving && b.time>=u.cooldown && u.movementWait==="body") blocked++;
      if(u.kind!=="spearman") continue;
      const h=b.view.store.units[u.id].heading;
      assert(Number.isFinite(h));
      if(u.preparingPike){brace++;assert.equal(h,u.heading);}
      else if(hits.has(u.id)&&!u.moving){
        aimed++;
        if(Math.cos(h-hits.get(u.id)!)<.999999) missed++;
      }else if(u.attackAt>=0){
        const v=b.store.get(u.attackTarget);
        if(!v||v.hp<=0||v.team===u.team||(v.x===u.x&&v.y===u.y)) continue;
        thrust++;
        if(Math.cos(h-Math.atan2(v.x-u.x,u.y-v.y))<.999999) missed++;
      }else if(u.moving && (u.x!==u.prevX||u.y!==u.prevY)){
        march++;
        if(Math.cos(h-Math.atan2(u.x-u.prevX,u.prevY-u.y))<0) backward++;
      }
    }
  }
  assert(b.result && !b.fault && !b.events.diagnostics.failures);
  const result={key,reverse,ticks:b.tick,win:b.result.winnerArmyId,reason:b.result.reason,
    survivors:[0,1].map(team=>units.filter(u=>u.team===team&&u.hp>0).length),
    march,backward,brace,thrust,aimed,missed,blocks,shots,blocked,impacts};
  assert.equal(result.reason,"elimination",key);
  assert.equal(backward+missed,0,key);
  if(key==="K5") assert(blocks>=7 && !impacts);
  if(key==="T4") assert(blocks>0 && impacts>0);
  if(key==="G3") assert(shots>=438 && blocked<=488);
  console.log(JSON.stringify(result));
  return result;
}
// Keep IDs, deployment, clocks and store.require(id) fixed. Only change enumeration.
function firstDifference(n:number) {
  const a=stressBattle(n,config), b=stressBattle(n,config);
  const left=a.store.units,right=b.store.units;
  Object.defineProperty(b.store,"units",{value:Object.freeze([...right].reverse())});
  const snapshot=(units:typeof left)=>units.map(u=>[u.id,u.x,u.y,u.hp,u.target,u.attackAt,u.heading]);
  assert.deepEqual(snapshot(left),snapshot(right));
  for(let tick=1;tick<=20;tick++){
    const phases:{name:string;rows:number[][]}[]=[];
    a.step(false,{begin(name){phases.push({name,rows:snapshot(left)});},end(){}});
    phases.push({name:"end",rows:snapshot(left)});
    let i=0,found=false;
    function compare(name:string){
      const phase=phases[i++];
      assert.equal(name,phase.name);
      if(found)return;
      const rows=snapshot(right);
      const id=rows.findIndex((row,j)=>row.some((value,k)=>value!==phase.rows[j][k]));
      if(id<0)return;
      found=true;
      console.log(JSON.stringify({size:2*n,tick,atStartOf:name,kind:left[id].kind,
        normal:phase.rows[id],reversed:rows[id]}));
    }
    b.step(false,{begin:compare,end(){}});
    compare("end");
    if(found)return;
  }
}
if(!process.argv.slice(2).length) for(const n of [125,250]){
  firstDifference(n);
  const key="mixed"+2*n;
  const a=run(key),b=run(key,true);
  console.log(JSON.stringify({key,sameWinner:a.win===b.win,deltaTicks:b.ticks-a.ticks,
    deltaImpacts:b.impacts-a.impacts,deltaShots:b.shots-a.shots}));
}
const args=process.argv.slice(2);
const scenes=args[0]==="fixed"?fixedDeployments:args.length?args:["G3","G10+1","T4","K5","G7-1","E1m"];
for(const key of scenes) run(key);

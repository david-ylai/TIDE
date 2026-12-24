import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { FrontSpace } from "../src/battle-core/front-space";
import { bodyPathClear } from "../src/battle-core/contact-space";
import { scoutPressure } from "../src/battle-core/frontage-pressure";
import { createCollision } from "../src/battle-core/collision";
import { step0811CTrial } from "../src/idlearmy/data/v43-tactics";

const b=stressBattle(200);
const {index,terrain,store}=b;
const reference={nearby:index.nearby.bind(index)};
let probes=0,blocked=0;
for(const tick of [0,45,90]){
  while(b.tick<tick)b.step();
  const living=store.units.filter(u=>u.hp>0);
  index.rebuild(store.units);
  const space=new FrontSpace(index);
  for(const u of living.filter((_,i)=>i%7===0)){
    for(const team of [0,1] as const){
      const hits=index.nearby(u.x,u.y,24,team);
      assert.deepEqual(index.nearbyEntries(u.x,u.y,24,team).map(e=>e.unit.id),hits.map(v=>v.id));
    }
    for(const distance of [0,6,12,24,48,82,130]){
      const to={x:u.x+.6*distance,y:u.y-.8*distance};
      for(const free of [false,true])for(const leaving of [false,true]){
        const query=(source:typeof reference)=>bodyPathClear(u,to,source,free,u,leaving,
          .92,terrain.opposingPathScale,terrain.friendlyRadius);
        const expected=query(reference);
        assert.equal(query(index),expected);
        assert.equal(query(space),expected);
        probes++;
        if(!expected)blocked++;
      }
    }
  }
  const actor=living[0];
  const foes=living.filter(v=>v.team!==actor.team);
  const claims=[{point:{x:actor.x+8,y:actor.y-6},radius:5}];
  const far=Array.from({length:32},(_,i)=>({point:{x:actor.x+500+i,y:actor.y},radius:10}));
  for(const angle of [0,.65,2.3]){
    const forward={x:Math.sin(angle),y:-Math.cos(angle)},side={x:-forward.y,y:forward.x};
    const band={left:0,right:1000,edgeAt:()=>({left:0,right:1000})};
    for(const wing of [undefined,band]){
      const run=(list:typeof claims)=>scoutPressure(actor,foes,forward,side,()=>true,list,terrain,space,.92,0,undefined,wing);
      assert.deepEqual(run(claims.concat(far)),run(claims));
    }
  }
}
assert(blocked>0 && blocked<probes);
// A moving body must still be retrieved by the last index bounds.
const v=store.units.find(u=>u.hp>0)!;
const {x,y}=v;
v.x+=100;
for(const source of [index,new FrontSpace(index)]){
  let calls=0;
  assert(source.someBody(x,y,1,u=>u===v));
  assert(!source.someBody(v.x,y,1,u=>u===v));
  assert(source.someBody(x,y,200,()=>{calls++;return true;}));
  assert.equal(calls,1);
}
v.x=x;

// Separate a coincident pair and check that an isolated unit stays put.
const scene=stressBattle(50);
const [a,c,alone,...rest]=scene.store.units;
for(const u of rest)u.hp=0;
c.x=a.x;c.y=a.y;
alone.x=a.x+100;
const before=[alone.x,alone.y];
const rules=step0811CTrial.rules;
createCollision(rules).resolveCollisions(scene.store,scene.index,scene.terrain);
assert(Math.hypot(c.x-a.x,c.y-a.y)>=(a.stats.radius+c.stats.radius)*rules.balance.softCollision-1e-6);
assert.deepEqual([alone.x,alone.y],before);
console.log({probes,blocked});

// Optional C and D stressBattle bundles. Use independent module instances
// so the preceding probes do not warm up either timed implementation.
if(process.argv.length>2){
  assert.equal(process.argv.length,4);
  const factories: (typeof stressBattle)[]=[];
  for(const specifier of process.argv.slice(2))factories.push((await import(specifier)).stressBattle);
  for(const ticks of [20,120]){
    const battles=factories.map(make=>make(500)),times:number[][]=[[],[]];
    const states=(battle:typeof b)=>battle.store.units.map(u=>[u.hp,u.x,u.y,u.target,u.attackAt,
      u.attackTarget,u.chargeRound,u.chargeDistance,u.chargeSpent]);
    for(let tick=0;tick<ticks;tick++){
      for(const j of tick%2?[1,0]:[0,1]){
        const battle=battles[j];
        assert(battle.acceptsCommands);
        const start=performance.now();
        battle.step();
        times[j].push(performance.now()-start);
        assert(!battle.fault);
      }
      assert.deepEqual(states(battles[0]),states(battles[1]));
    }
    assert.equal(battles[0].exportAI("json"),battles[1].exportAI("json"));
    const summary=times.map(t=>({mean:t.reduce((sum,v)=>sum+v,0)/ticks,
      p95:t.slice().sort((a,b)=>a-b)[Math.ceil(ticks*.95)-1]}));
    console.log({ticks,summary,faster:times[1].filter((d,i)=>d<times[0][i]).length});
  }
}

import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { step0811CourseTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { SiegeAI, type SiegeSnapshot } from "../src/battle-core/soldier-ai/siege-ai";
import type { CityActor, CityMap } from "../src/battle-core/soldier-ai/siege-city";
import { soldierTickRate } from "../src/battle-core/soldier-ai/ai-config";

const map:CityMap = {
  nodes:Array.from({length:32},(_,i)=>({id:String(i),x:i%8*10,y:Math.floor(i/8)*10,z:0})),
  links:Array.from({length:32},(_,i)=>[1,8].filter(d=>d===1? i%8<7:i<24)
    .map(d=>({id:i+"-"+(i+d),from:String(i),to:String(i+d),width:3}))).flat(),
  buildings:[{x:14,y:14,width:2,height:2,roof:10},{x:54,y:24,width:2,height:2,roof:10}]
};

function bench(total:number,mode:"local"|"global"|"separate"|"bottleneck"|"remnants",steps:number) {
  const half=total/2;
  const roster=Array.from({length:total},(_,id)=>({id,kind:"infantry" as const,squad:Math.floor(id/25)}));
  const sim=new SiegeAI(trial.rules,map,"large",half,[],roster.slice(0,half),[],[]);
  const left=roster.slice(0,half).map(({id})=>id);
  const right=roster.slice(half).map(({id})=>id);
  const node=(i:number)=>String(Math.floor((i%half)/8)%4*8 + ((i%half)%8));
  const sides=[left,right].map(ids=>ids.map(id=>({id,node:node(id)})));
  const actors:CityActor[]=roster.map(({id,kind,squad})=>{
    const defender=id>=half;
    const targets=sides[defender?0:1];
    const far=mode==="bottleneck" || mode==="remnants";
    const foes=far ? targets.slice(0,3).map(t=>({...t,node:defender?"0":"31"})) :
      mode==="global" ? targets : mode==="separate" ? targets.slice() : Array.from({length:16},(_,j)=>targets[(id%half+j)%half]);
    return {id,regiment:squad,kind,width:1,defender,range:11,
      node:far ? defender?"31":"0":node(id),foes,
      goal:mode==="bottleneck" ? defender?"0":"31":undefined};
  });
  const f:SiegeSnapshot={
    alive:new Set(left),defendersAlive:new Set(right),onWall:new Map(),paused:new Set(),
    breakthroughPossible:false,combatPossible:true,sites:new Map(),requests:[],wall:[],engines:[],
    bodies:[],clear:()=>true,passages:[],entrants:[],forces:[],progress:[],
    streets:{free:new Map(),blocked:new Set()},cityActors:actors,inside:true
  };
  const times:number[]=[];
  let moves=0,attacks=0;
  for(let tick=0;tick<steps+5;tick++) {
    const start=performance.now();
    const result=sim.step(tick,[],()=>f);
    const ms=performance.now()-start;
    assert(result.phase==="active" && result.city.size===total);
    if(tick<5) continue;
    times.push(ms);
    let moved=0,hit=0;
    for(const o of result.city.values()) {
      if(o.action==="move") moved++;
      if(o.action==="melee") hit++;
    }
    if(mode==="global" || mode==="separate" || mode==="local") assert.equal(hit,total);
    if(mode==="remnants" || mode==="bottleneck") assert(moved>0 && moved<=12);
    moves+=moved;
    attacks+=hit;
  }
  times.sort((a,b)=>a-b);
  const q=(p:number)=>+times[Math.ceil(p*steps)-1].toFixed(3);
  console.log(JSON.stringify({total,mode,steps,p50:q(.5),p95:q(.95),max:q(1),
    overBudget:times.filter(v=>v>1000/soldierTickRate).length,moves,attacks}));
}
for (const total of [100,500,1000]) {
  bench(total,"local",100);
  bench(total,"remnants",60);
  bench(total,"bottleneck",60);
  bench(total,"global",30);
  if(total===1000) bench(total,"separate",30);
}

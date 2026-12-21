import assert from "node:assert/strict";
import type { BattlePhase,BattleStepObserver } from "../src/battle-core/observation";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { prototypeArmy,type PrototypePlacement } from "../src/idlearmy/data/c1-scenarios";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step0810HTrial } from "../src/idlearmy/data/v43-tactics";

function battle(n:number){
  const side=(blue:boolean)=>{
    const slots:PrototypePlacement[]=[];
    for(let i=0;i<n/25;i++){
      const y=Math.floor(i/8)*86;
      slots.push([(["shield","swordsman","spearman","archer","cavalry"] as const)[i%5],24,
        60+i%8*120,blue?640+y:465-y]);
    }
    return prototypeArmy(blue?"blue":"red",slots);
  };
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration:step0810HTrial,
    armies:[side(true),side(false)],seed:43});
  assert.equal(b.store.units.length,2*n);
  const units=b.store.units;
  for(const [i,u] of units.entries()){
    assert(b.terrain.isFree(u,u.stats.radius),"outside field");
    for(let j=0;j<i;j++){
      const v=units[j];
      assert(Math.hypot(u.x-v.x,u.y-v.y)>=u.stats.radius+v.stats.radius-1e-6,"deployment overlap "+u.squad+"/"+v.squad);
    }
  }
  return b;
}
if(process.env.STRESS){
  for(const n of [50,100,200,300,500,1000]){
    let b:ArmyBattle;
    try{b=battle(n);}catch(e){console.log(n,String(e));continue;}
    const times:number[]=[];
    const phases:Partial<Record<BattlePhase,number>>={};
    let last:BattlePhase|undefined,at=0;
    const boundary=(phase?:BattlePhase)=>{
      const now=performance.now();
      if(last)phases[last]=(phases[last]??0)+now-at;
      last=phase;
      at=now;
    };
    const observer:BattleStepObserver={begin:boundary,end:()=>boundary()};
    for(let i=0;i<120 && !b.result;i++){
      const start=performance.now();
      b.step(true,observer);
      times.push(performance.now()-start);
      assert(!b.fault);
    }
    console.error(JSON.stringify({perSide:n,ticks:times.length,phaseTotalsMs:phases,heapBytes:process.memoryUsage().heapUsed}));
    times.sort((a,b)=>a-b);
    console.log(n,times.length,times[Math.floor(times.length*.95)].toFixed(2),b.exportAI("json"));
  }
}

import { BattleRecovery, limits, loosen, routeBudget } from "../src/battle-core/soldier-ai/battle-recovery";
import { MovementArbiter } from "../src/battle-core/soldier-ai/movement-arbiter";
import type { Soldier,Point } from "../src/battle-core/domain";
import type { SoldierStore } from "../src/battle-core/soldier-store";
import type { BattleTerrain } from "../src/battle-core/terrain";
import type { SquadPosition } from "../src/battle-core/squad-tactics";

function fixture(count=2){
  const units=Array.from({length:count},(_,id)=>({id,hp:20,x:id*100,y:20,squad:id,team:id%2,
    kind:"infantry",attackAt:-1,target:-1,stats:{radius:5,speed:50}} as Soldier));
  const groups=units.map(u=>({x:u.x,y:u.y,squad:{id:u.id,team:u.team,members:[u.id]},living:[u]} as SquadPosition));
  const store={get:(id:number)=>units[id],require:(id:number)=>units[id]} as unknown as SoldierStore;
  const nav={revision:0,route:()=>[] as Point[],waypoint:(_u:Soldier,p:Point[])=>p[0]};
  const terrain={navigation:nav,isFree:()=>true,canMove:(_u:Point,v:Point)=>v.y<25,attackRange:()=>15,
    passages:{goals:new Map(),squads:new Set()}} as unknown as BattleTerrain;
  const rec=new BattleRecovery();
  const update=(tick:number,controlled=false)=>rec.update(groups,undefined,undefined,store,terrain,
    tick,tick/20,undefined,()=>controlled,()=>false);
  return {rec,update,units,terrain,store,nav,groups};
}
{
  const {rec,update,units:[u,v],nav,terrain}=fixture();
  assert.deepEqual(limits(u,4),[4,8,15]);
  assert.deepEqual(limits({...u,meleeStyle:"sword"},4),[3,6,12]);
  assert.deepEqual(limits({...u,kind:"cavalry",chargeSpent:true},4),[3,6,10]);
  assert.deepEqual(limits({...u,kind:"cavalry"},4),[2,4,7]);
  assert.deepEqual([1,3,5,6,12].map(n=>loosen(n,20)),[3,2,2,1,0]);
  for(let i=1;i<=7;i++){
    u.target=i%2?v.id:-1;
    update(i);
    assert.equal(rec.inspect(0)?.stage,i<2?0:i<4?1:i<7?2:3);
  }
  assert.deepEqual(rec.goal(0),{x:100,y:20});
  update(8,true);
  assert.equal(rec.inspect(0)?.wait,"control");
  assert(!rec.goal(0));
  terrain.passages!.goals.set(0,{phase:"queue",gate:"bridge",goal:{x:2,y:20},files:1});
  update(9);
  assert.equal(rec.inspect(0)?.wait,"passage");
  terrain.passages!.goals.clear();
  nav.revision++;
  v.y=35;
  update(10);
  assert(rec.inspect(0)?.unreachable);
  nav.route=()=>[{x:50,y:8}];
  nav.revision++;
  update(11);
  assert.deepEqual(rec.goal(0),{x:50,y:8});
}
{
  const {rec,units:[u],update}=fixture();
  for(let i=1;i<=4;i++){
    u.prevX=u.x;u.prevY=u.y;
    u.intendedTravel={x:i%2?1:-1,y:0};
    u.moving=true;
    u.x+=u.intendedTravel.x;
    update(i);
  }
  assert.equal(rec.inspect(0)?.excludedUntil,12);
  assert(rec.reject(0,u,11) && !rec.reject(0,u,12));
  assert.equal(rec.inspect(0)?.idle,4);
}
{
  const {rec,update,units,terrain,groups}=fixture(60);
  terrain.canMove=()=>false;
  for(let i=1;i<=160;i++)update(i);
  const report=JSON.parse(rec.export("json"));
  assert.equal(report.performance.peakPlans,routeBudget);
  assert.equal(report.performance.maxDelay,4);
  assert.equal(report.ai.diagnoses,1);
  assert.equal(rec.inspect(0)?.audit?.blocked.length,60);
  for(const u of units.slice(2)){u.hp=0;groups[u.id].living=[];}
  update(161);
  assert(!rec.inspect(2));
}
{
  const {rec,store,terrain,units:[a,,b,v]}=fixture(4);
  const arb=new MovementArbiter(rec);
  for(let tick=1;tick<=7;tick++){
    arb.begin(tick);
    for(const u of [b,a])arb.propose(u,5,[{task:"fill",claim:{point:{x:100,y:20},kind:"fill",target:v.id}}]);
    arb.resolve(store,terrain);
    assert.equal(arb.task(b.id),"reserve");
    assert(arb.commit(a.id) && !arb.commit(a.id));
    if(tick===7)v.hp=0;
    arb.afterCombat(store,()=>false);
  }
  assert(arb.inspect().every(row=>!row.slot));
}
{
  const b=battle(50);
  assert.equal(b.observeSoldier(),undefined);
  b.step(true);
  assert.equal(JSON.parse(b.exportAI("json")!).performance.measuredTicks,1);
  const id=b.store.units[0].id,snapshot=b.observeSoldier(id)!;
  snapshot.position.x=-50;
  assert.notEqual(b.observeSoldier(id)?.position.x,-50);
  assert.deepEqual(Object.keys(JSON.parse(b.exportAI("json")!)),["overall","cavalry","ai","performance"]);
  assert(b.exportAI("csv")?.startsWith("category,metric,value\n"));
}

// Timing and selection must not affect the solver or retain mutable state.
{
  const a=battle(50),b=battle(50);
  while(!a.result && a.tick<1500){
    a.step(true);
    b.step();
    a.observeSoldier(a.store.units[0].id);
    assert.equal(a.tick,b.tick);
    for(const u of a.store.units){
      const v=b.store.require(u.id);
      assert(u.hp===v.hp && u.x===v.x && u.y===v.y && u.target===v.target && u.attackAt===v.attackAt);
    }
  }
  assert(a.result && b.result && !a.fault && !b.fault);
  const left=JSON.parse(a.exportAI("json")!),right=JSON.parse(b.exportAI("json")!);
  assert.equal(left.overall.deaths,left.overall.initial-left.overall.survivors);
  assert.deepEqual(left.overall,right.overall);
  assert.deepEqual(left.cavalry,right.cavalry);
  assert.deepEqual(left.ai,right.ai);
  assert.equal(right.performance.p95Ms,null);
}

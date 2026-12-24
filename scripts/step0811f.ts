import { createHash } from "node:crypto";
import { ChargePriority } from "../src/battle-core/soldier-ai/charge-priority";
import type { Soldier } from "../src/battle-core/domain";
import { stressBattle } from "./soldier-stress";
import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { prototypeArmy,type PrototypePlacement } from "../src/idlearmy/data/c1-scenarios";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step0811CoordTrial,step0811HGTrial,step0811HHTrial,step0811GTrial,step0811FContactTrial,step0811ETrial,step0811FTrial,step0811FFastTrial } from "../src/idlearmy/data/v43-tactics";
import { SeededRng } from "../src/battle-core/seeded-rng";
import { pairedPhases,reuseFront,type FrontPlan } from "../src/battle-core/front-schedule";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import type { SquadPosition } from "../src/battle-core/squad-tactics";

const profiles={coord:step0811CoordTrial,HG:step0811HGTrial,HH:step0811HHTrial,E:step0811ETrial,F:step0811FTrial,fast:step0811FFastTrial,contact:step0811FContactTrial,G:step0811GTrial};
type Mode=keyof typeof profiles;
function fixture(mode:Mode,seed:number,swap:boolean){
  const rng=new SeededRng(seed);
  const types=Array.from({length:10},(_,i)=>(["shield","swordsman","spearman","archer","cavalry"] as const)[i%5]);
  for(let i=types.length-1;i>0;i--){
    const j=rng.nextUint32()%(i+1);
    [types[i],types[j]]=[types[j],types[i]];
  }
  const side=(blue:boolean)=>{
    const slots:PrototypePlacement[]=types.map((kind,i)=>{
      const depth=90+Math.floor(i/8)*90;
      return [kind,24,60+i%8*120,560+(blue?depth:-depth)];
    });
    return prototypeArmy(blue?"blue":"red",blue===swap?slots.reverse():slots);
  };
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration:profiles[mode],
    armies:[side(true),side(false)],seed});
  const units=b.store.units;
  assert.equal(units.length,500);
  const key=(i:number,flip:boolean)=>{
    const u=units[i];
    assert(b.terrain.isFree(u,u.stats.radius));
    return [u.kind,u.meleeStyle,u.stats.hp,u.x.toFixed(5),(flip?1120-u.y:u.y).toFixed(5)].join("/");
  };
  assert.equal(b.terrain.world.height,1120);
  const keys=(side:number)=>units.flatMap((u,i)=>u.team===side?[key(i,!!side)]:[]).sort();
  assert.deepEqual(keys(0),keys(1));
  for(const [i,u] of units.entries())for(let j=0;j<i;j++){
    const v=units[j];
    assert(Math.hypot(u.x-v.x,u.y-v.y)>=u.stats.radius+v.stats.radius-1e-6);
  }
  return b;
}

function match(mode:Mode,seed:number,swap:boolean){
  const b=fixture(mode,seed,swap);
  const digest=mode==="coord"?createHash("sha256"):undefined;
  const open=new Map<number,number>(),waiting=new Map<number,number>(),assigned=new Set<number>();
  const delays:number[]=[],attacks:number[]=[],impact=[0,0],second=[0,0];
  const rounds=new Map<string,Set<number>>();
  let ms=0;
  b.events.subscribe(e=>{
    digest?.update(JSON.stringify([e.tick,e.type,e.sourceId,e.targetId,e.amount]));
    if(e.sourceId===null)return;
    const u=b.store.units[e.sourceId];
    if(e.type==="attackStarted" && waiting.has(u.id)){
      attacks.push(e.tick-waiting.get(u.id)!);
      waiting.delete(u.id);
    }
    if(e.type!=="chargeImpact" || e.targetId===null)return;
    const key=u.id+"/"+u.chargeRound;
    const targets=rounds.get(key)??new Set<number>();
    assert(!targets.has(e.targetId) && targets.size<2);
    targets.add(e.targetId);
    rounds.set(key,targets);
    impact[u.team]++;
    if(targets.size===2)second[u.team]++;
  });
  while(b.acceptsCommands && b.tick<2400){
    const start=performance.now();
    b.step();
    ms+=performance.now()-start;
    digest?.update(JSON.stringify(b.store.units.map(u=>[u.hp,u.x,u.y,u.target,u.attackAt,u.attackTarget,
      u.chargeRound,u.chargeSpent,u.heading,u.control])));
    digest?.update(JSON.stringify([...b.regimentalFormation.commands.values()].map(c=>[
      c.targetSquad,c.chaseOwner,c.reliefTarget,c.standby,c.destination])));
    assert(!b.fault && !b.events.diagnostics.failures);
    const active=new Set<number>();
    for(const r of b.describeFrontRank()??[]){
      if(r.state!=="assigned" && r.state!=="vacant" && r.state!=="arrived")continue;
      active.add(r.owner);
      if(!open.has(r.owner))open.set(r.owner,r.tick);
      if(r.state==="assigned")assigned.add(r.owner);
      if(r.state==="arrived" && r.backup!==undefined){
        delays.push(r.tick-open.get(r.owner)!);
        open.delete(r.owner);
        if(!waiting.has(r.backup))waiting.set(r.backup,r.tick);
      }
    }
    for(const id of open.keys())if(!active.has(id))open.delete(id);
  }
  assert.equal(b.result?.reason,"elimination");
  return {mode,seed,swap,ticks:b.tick,winner:b.result!.winnerArmyId,alive:b.store.units.filter(u=>u.hp>0).length,
    assigned:assigned.size,delays,attacks,impact,second,ms:ms/b.tick,digest:digest?.digest("hex")};
}

function verifyPriority(){
  const riders=Array.from({length:6},(_,id)=>({
    id,team:id<3?0:1,x:(id%3)*15,y:id<3?600:590,hp:20,kind:"cavalry",
    attackAt:1,attackTarget:(id+3)%6
  } as Soldier));
  const get=(id:number)=>riders[id];
  const ids=(units:readonly Soldier[])=>units.map(u=>u.id);
  const priority=new ChargePriority();
  assert.equal(priority.order(riders,.95,19,get,()=>true),riders);
  assert.equal(priority.order(riders,1,20,get,u=>u.team===0),riders);
  assert.deepEqual(ids(priority.order(riders,1,20,get,()=>true)),[0,4,2,3,1,5]);
  assert.deepEqual(ids(priority.order(riders,1,21,get,()=>true)),[3,1,5,0,4,2]);
  assert.deepEqual(ids(riders),[0,1,2,3,4,5]);
  const flipped=[...riders.slice(3),...riders.slice(0,3)];
  assert.deepEqual(ids(new ChargePriority().order(flipped,1,20,get,()=>true)),[0,4,2,3,1,5]);
  riders[3].attackTarget=1;
  riders[1].hp=0;
  riders[2].coastingStep=true;
  assert.equal(priority.order(riders,1,22,get,()=>true),riders);
}

function verify(){
  verifyPriority();
  const contact=profiles.contact;
  assert.equal(sandboxConfiguration(contact.version,contact.rulesVersion).configuration,contact);
  assert.throws(()=>validateConfiguration({...contact,rules:{...contact.rules,
    soldierAI:{...contact.rules.soldierAI!,pairedFront:"fast"}}}));
  const b=fixture("F",43,false);
  const positions=b.squads.map(squad=>{
    const first=b.store.units[squad.members[0]];
    return {squad,x:first.x-first.slotX,y:first.y-first.slotY} as SquadPosition;
  });
  const phases=pairedPhases(positions);
  assert.deepEqual(pairedPhases(positions.slice().reverse()),phases);
  const renamed=positions.map(p=>({...p,squad:{...p.squad,id:100-p.squad.id}}));
  const changed=pairedPhases(renamed);
  for(let i=0;i<10;i++){
    assert.equal(phases.get(i),i);
    assert.equal(phases.get(19-i),i);
    assert.equal(changed.get(100-i),i);
    assert.equal(changed.get(81+i),i);
  }
  for(const fast of [false,true]){
    const trial=fast?profiles.fast:profiles.F;
    assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
    assert.throws(()=>sandboxConfiguration(trial.version,profiles.E.rulesVersion));
    assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
      soldierAI:{...trial.rules.soldierAI!,frontSchedule:undefined}}}));
    for(const stage of ["engage","breakthrough"]){
      const period=stage==="engage"?(fast?3:4):(fast?4:6);
      const plan:FrontPlan={tick:0,stage,closeUp:false,ready:new Set(),members:[b.store.units[0]],foes:[b.store.units[250]]};
      const reuse=(id:number,tick:number,stale=false)=>reuseFront(plan,phases.get(id)!,tick,stage,false,
        plan.members,plan.ready,plan.foes,stale,fast);
      for(let i=0;i<10;i++)for(let tick=1;tick<=period;tick++){
        assert.equal(reuse(i,tick),reuse(19-i,tick));
        assert.equal(reuse(i,tick),tick<period && (tick+i)%period!==0);
        assert(!reuse(i,tick,true));
      }
    }
  }
}

function bench(ticks:number){
  const {G,contact,...others}=profiles;
  const selected=process.argv[3]==="sync"?{contact,G}:{...others,contact};
  const runs=Object.entries(selected).map(([name,profile])=>({name,b:stressBattle(500,profile),times:[] as number[]}));
  // Rotate the first mover. Ignore construction, telemetry and reporting.
  for(let tick=0;tick<ticks;tick++)for(let j=0;j<runs.length;j++){
    const {b,times}=runs[(tick+j)%runs.length];
    assert(b.acceptsCommands);
    const start=performance.now();
    b.step();
    times.push(performance.now()-start);
    assert(!b.fault);
  }
  for(const {name,times,b} of runs){
    const mean=times.reduce((a,x)=>a+x,0)/ticks,p95=times.sort((a,b)=>a-b)[Math.ceil(ticks*.95)-1];
    console.log(JSON.stringify({name,ticks,mean,p95,alive:b.store.units.filter(u=>u.hp>0).length}));
  }
}

verify();
if(process.argv[2]==="bench"){
  bench(21);
  bench(120);
}else if(process.argv[2]){
  const mode=process.argv[2] as Mode;
  assert(Object.hasOwn(profiles,mode));
  assert(process.argv.length>3);
  for(const seed of process.argv.slice(3).map(Number)){
    const first=match(mode,seed,false);
    console.log(JSON.stringify(first));
    const reversed=match(mode,seed,true);
    console.log(JSON.stringify(reversed));
    if(mode==="coord"){
      assert.equal(first.digest,reversed.digest,"roster permutation changed the battle");
      assert.equal(first.winner,reversed.winner);
      assert.equal(first.ticks,reversed.ticks);
    }
  }
}

import assert from "node:assert/strict";
import { balancedTurns } from "../src/battle-core/soldier-ai/charge-priority";
import { PursuitPlan } from "../src/battle-core/soldier-ai/pursuit-plan";
import { breachAxis } from "../src/battle-core/soldier-ai/breakthrough-plan";
import type { SquadPosition } from "../src/battle-core/squad-tactics";
import type { RegimentCommand } from "../src/battle-core/regiment-formation";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { step0811CoordTrial as trial } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { stressBattle } from "./soldier-stress";

assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,soldierAI:{
  ...trial.rules.soldierAI!,shieldSupport:undefined}}}));
{
  // The same deployment with external IDs preserved, unlike the mirrored
  // 500-unit fixture that renames each formation when reversing the list.
  const make=(reverse:boolean)=>{
    const armies=([true,false] as const).map(blue=>{
      const side=prototypeArmy(blue?"blue":"red",[
        ["cavalry",15,650,blue?670:450],["archer",15,480,blue?760:360],
        ["shield",15,480,blue?670:450]]);
      const roster=[...side.progress.formations];
      if(reverse)roster.push(roster.shift()!);
      return {...side,progress:{...side.progress,formations:roster}};
    });
    const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),seed:11,
      configuration:trial,armies:[armies[0],armies[1]]});
    for(const army of b.armies)assert.deepEqual(army.formations.map(f=>f.progress.id),
      armies[army.side].progress.formations.map(f=>f.id));
    return b;
  };
  const a=make(false),b=make(true);
  const read=(m:ArmyBattle)=>m.store.units.map(u=>[u.id,u.formationId,u.x,u.y,u.hp,u.attackTarget,u.target]);
  for(let tick=0;tick<110;tick++){
    assert.deepEqual(read(a),read(b));
    assert.deepEqual(a.powers,b.powers);
    a.step();b.step();
  }
  const units=a.store.units,ids=units.map(u=>u.id);
  const x=balancedTurns(units,20),y=balancedTurns(units,21);
  assert.deepEqual(units.map(u=>u.id),ids);
  assert.deepEqual(x.map(u=>u.id).sort((i,j)=>i-j),ids);
  assert.deepEqual(y.filter(u=>u.hp>0).slice(0,4).map(u=>u.team),[1,0,0,1]);
  assert.deepEqual(x.filter(u=>u.hp>0).slice(0,4).map(u=>u.team),[0,1,1,0]);
}
const b=stressBattle(125,trial);
const front=(n:number,count:number,x:number):SquadPosition=>{
  const squad=b.squads[n];
  return {squad,living:squad.members.slice(0,count).map(i=>b.store.units[i]),x,y:0,left:x,right:x,top:0,bottom:0};
};
const riders=front(4,8,10),infantry=front(1,8,12),other=front(2,8,40);
const remnant=front(5,3,0),main=front(6,10,100),second=front(7,1,60);
const cmd=(p:SquadPosition):RegimentCommand=>b.regimentalFormation.commands.get(p.squad.regimentId!)!;
const plan=new PursuitPlan();
function run(time:number,enemies=[remnant,main],blocked?:SquadPosition){
  const friends=[riders,infantry,other];
  for(const p of friends)Object.assign(cmd(p),{standby:false,chaseOwner:undefined,reliefTarget:undefined});
  plan.update(friends,enemies,cmd,(p,e)=>p===blocked?Infinity:Math.abs(p.x-e.x),
    ()=>20,()=>false,()=>true,time,1.5,1,40);
}
run(0);
assert.equal(cmd(infantry).chaseOwner,5);
assert.equal(cmd(riders).reliefTarget,6);
assert.equal(cmd(other).reliefTarget,6);
run(1);
assert.equal(cmd(infantry).chaseOwner,5);
run(1.6);
assert.equal(cmd(riders).chaseOwner,5);
run(1.7,[remnant,main],riders);
assert.equal(cmd(infantry).chaseOwner,5);
remnant.right=80;
run(1.8);
assert.equal([riders,infantry,other].filter(p=>cmd(p).chaseOwner===5).length,2);
remnant.right=0;
run(2,[second,remnant]);
assert.equal(cmd(other).chaseOwner,7);
assert(cmd(riders).standby);
run(2.1,[main,second]);
assert(!cmd(riders).standby && cmd(riders).reliefTarget===6);
{
  const rider=riders.living[0],center={x:450,y:500},straight={x:0,y:-1},goal={x:450,y:400};
  const a={...second.living[0],kind:"archer" as const,...goal};
  const alternative={...a,x:475,id:900,squad:main.squad.id};
  Object.assign(rider,center);
  const aim=(reserved:Set<number>)=>breachAxis([rider],center,straight,goal,[a,alternative],b.terrain,
    1,58,()=>0,trial.rules,reserved);
  assert.deepEqual(aim(new Set()),straight);
  assert(aim(new Set([a.squad])).x>0);
}
console.log("Roster, alternating turns, pursuit handoff, reserve and breakthrough passed");
if(process.argv.includes("--large")){
  const match=stressBattle(500,trial),reverse=stressBattle(500,trial,true);
  const log=(battle:ArmyBattle)=>{
    const events:string[]=[];
    battle.events.subscribe(e=>events.push(JSON.stringify([e.type,e.sourceId,e.targetId,e.amount])));
    return events;
  };
  const a=log(match),z=log(reverse);
  const state=(battle:ArmyBattle)=>JSON.stringify(battle.store.units.map(u=>[u.x,u.y,u.hp,u.target,
    u.attackTarget,u.attackAt,u.heading,u.chargeRound,u.chargeSpent,u.control]));
  let impacts=0;
  match.events.subscribe(e=>{if(e.type==="chargeImpact")impacts++;});
  while(match.acceptsCommands && match.tick<2400){
    match.step();
    reverse.step();
    assert(!reverse.fault && !reverse.events.diagnostics.failures);
    assert.deepEqual(a,z);
    a.length=z.length=0;
    assert(state(match)===state(reverse),"1000-unit state mismatch at "+match.tick);
    assert(!match.fault && !match.events.diagnostics.failures);
  }
  assert.equal(match.result?.reason,"elimination");
  assert.deepEqual(match.result,reverse.result);
  console.log(match.tick,impacts,match.store.alive);
}

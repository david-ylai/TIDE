import type { RegimentCommand } from "../src/battle-core/regiment-formation";
import { CavalryApproach } from "../src/battle-core/soldier-ai/cavalry-ai";
import type { Soldier } from "../src/battle-core/domain";
import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step0810ETrial as configuration } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { coneLine,coneRows,crossing,entryValue,liveTail,MountedLanes } from "../src/battle-core/soldier-ai/mounted-lanes";

assert.equal(configuration.version,"v43-soldiers-10-111111");
assert.equal(sandboxConfiguration(configuration.version,configuration.rulesVersion).configuration,configuration);
assert.throws(()=>validateConfiguration({...configuration,rules:{...configuration.rules,
  soldierAI:{...configuration.rules.soldierAI!,envelopment:undefined}}}));
assert.deepEqual(coneRows(15,6),[1,3,5,6]);
assert.deepEqual(coneRows(15,5),[1,2,3,4,5]);
assert.deepEqual(coneRows(3,6),[1,2]);
assert.deepEqual(coneRows(2,6),[2]);
assert.deepEqual(coneRows(1,6),[1]);

const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration});
const riders=b.store.units.filter(u=>u.kind==="cavalry").slice(0,15);
const rider=riders[0],friend=b.store.units.find(u=>u.team===rider.team && u.kind==="infantry")!;
const f={x:0,y:-1},center={x:480,y:600},end={x:480,y:510};
const crossingFriend={...friend,x:460,y:555,moving:true,intendedTravel:{x:2,y:0}};
const before=structuredClone(crossingFriend);
assert(crossing(center,end,crossingFriend,0,1,12));
assert(!crossing(center,end,crossingFriend,1.5,1,12));
assert.deepEqual(before,crossingFriend);
const claims=new MountedLanes();
claims.reserve("a",rider,center,end,end,4,0,32);
const cost=(t:number)=>claims.cost("b",rider,center,end,end,t,32);
assert(cost(.25)>cost(.3) && cost(.3)>0 && cost(.6)===0);
claims.prune(new Set(["a"]),new Set(),.1);
assert.equal(cost(.1),0);
const line=coneLine(riders,center,f,b.terrain,[],0,true);
assert.equal(line.slots.size,15);
assert.equal(new Set([...line.slots.values()].map(p=>p.y)).size,4);
const edge=coneLine(riders,{x:10,y:600},f,b.terrain,[],0,true);
for(const p of edge.slots.values())assert(10-p.x>=rider.stats.radius);
const foe={...b.store.units.find(u=>u.team!==rider.team)!,...end,facing:Math.PI,attackAt:-1};
const pike={...foe,kind:"spearman" as const,brace:{heading:Math.PI,readyAt:1}};
assert.equal(entryValue(pike,center,.5),25);
assert.equal(entryValue(pike,center,1),5);
assert.equal(entryValue(pike,{x:470,y:480},1),55);
const tail={...rider,...center,chargeDistance:58,chargeSpent:false};
assert(liveTail(tail,f,[foe],b.terrain,.05));
assert(!liveTail({...tail,chargeStoppedSeconds:.2},f,[foe],b.terrain,.05));
assert(!liveTail({...tail,chargeSpent:true},f,[foe],b.terrain,.05));
assert(!liveTail(tail,f,[{...foe,y:640}],b.terrain,.05));

// A broad stationary front with real collision, windup and charge resolution.
const trial=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration,armies:[
  prototypeArmy("blue",[["cavalry",15,480,750]]),prototypeArmy("red",[["archer",25,480,390]])]});
const blue=trial.store.units.filter(u=>!u.team),red=trial.store.units.filter(u=>u.team);
red.forEach((u,i)=>{
  u.x=u.prevX=480+(i-(red.length-1)/2)*12;
  u.y=u.prevY=390;
  u.control={untilTick:300,immuneUntilTick:0};
});
trial.index.rebuild(trial.store.units);
const hits=new Set<number>();
trial.events.subscribe(e=>{
  if(e.type==="chargeImpact" && e.sourceId!==null)hits.add(e.sourceId);
});
for(let i=0;i<140 && trial.acceptsCommands;i++){
  trial.step();
  assert(!trial.fault && !trial.events.diagnostics.failures);
}
console.log({participants:hits.size,riders:blue.length});
assert(hits.size>=Math.ceil(.8*blue.length));

// Drive the real command planner independently of the combat clock. A stationary
// squad here simulates the movement solver denying every requested displacement.
b.step();
const id=rider.regimentId!;
function fixture(){
  const planner=new CavalryApproach(configuration.rules.cavalryTrial!,true,true,true,true);
  const cmd:RegimentCommand={...b.regimentalFormation.commands.get(id)!,mountedContact:undefined};
  const line=riders.slice(0,3).map((u,i)=>({...u,x:480,y:600+16*i,moving:true,chargeDistance:58,
    chargeArmed:true,chargeSpent:false,attackAt:-1}));
  const target={...foe,x:480,y:475};
  const pack=(living:Soldier[])=>({
    squad:b.squads[living[0].squad],living,x:living[0].x,y:living[0].y,
    left:living[0].x,right:living[0].x,top:living[0].y,bottom:living.at(-1)!.y,
  });
  function update(tick:number,ally?:Soldier){
    planner.update([pack(line),pack([target]),...(ally?[pack([ally])]:[])],new Map([[id,cmd]]),
      b.terrain,tick/20,.05);
  }
  return {cmd,line,update};
}
{
  const {cmd,line,update}=fixture();
  update(0);
  assert(cmd.flankManeuver?.impactLine);
  line[0].chargeSpent=true;
  for(let t=1;t<=45;t++){
    line[1].y-=.7;
    line[2].y-=.7;
    update(t);
    assert(cmd.mountedContact?.activeTail?.has(line[2].id));
    assert.equal(cmd.mountedContact?.activeTail?.has(line[0].id),false);
  }
  line[1].chargeStoppedSeconds=.2;
  update(46);
  assert.deepEqual([...cmd.mountedContact!.activeTail!],[line[2].id]);
  line[2].chargeStoppedSeconds=.2;
  update(47);
  assert(!cmd.flankManeuver && !cmd.mountedContact?.retainMarch);
}
{
  const {cmd,line,update}=fixture();
  update(0);
  line.forEach(u=>u.moving=false);
  for(let i=1;i<7;i++){
    update(i);
    assert(cmd.flankManeuver);
  }
  update(7);
  assert(!cmd.flankManeuver && cmd.mountedContact?.rejoin);
}
{
  const {cmd,update}=fixture();
  const crossingUnit={...crossingFriend,x:458,y:552};
  const intact=structuredClone(crossingUnit);
  update(0,crossingUnit);
  assert.deepEqual(crossingUnit,intact);
  assert(!cmd.flankManeuver || Math.abs(cmd.destination.x-480)>1);
}

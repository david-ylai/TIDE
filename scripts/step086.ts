// Controlled crossing drills. Only the red formation is scripted; riders use
// the ordinary 20 Hz battle, movement, collision, targeting and damage code.
import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { prototypeArmy } from "../src/idlearmy/data/c1-scenarios";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { step08Trial, step0811GTrial,step0811FContactTrial,step0811FFastTrial,step0811FTrial,step0811ETrial,step0811CTrial,step0810HTrial,step0810FTrial,step0810ETrial, step086Trial, step089Trial, step088Trial, step087Trial } from "../src/idlearmy/data/v43-tactics";
import { snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";

const tested=process.env.PAIRED_FRONT==="sync" ? step0811GTrial : process.env.PAIRED_FRONT==="contact" ? step0811FContactTrial : process.env.PAIRED_FRONT==="fast" ? step0811FFastTrial : process.env.PAIRED_FRONT==="standard" ? step0811FTrial : process.env.FRONT_SCHEDULE ? step0811ETrial : process.env.MOUNTED_RECOVERY ? step0811CTrial : process.env.RECOVERY ? step0810HTrial : process.env.WAVES ? step0810FTrial : process.env.LANES ? step0810ETrial : process.env.DISTRIBUTE ? step089Trial : process.env.RETARGET ? step088Trial : process.env.PURSUIT ? step087Trial : step086Trial;

function cross(configuration: typeof step08Trial, speed:number, start:number, reverse=false) {
  const b=new ArmyBattle({...scenarioSetup(cavalryScenario("K2")),configuration});
  const riders=b.store.units.filter(u=>u.team===0), archers=b.store.units.filter(u=>u.team===1);
  const idle=new Map<number,number>();
  let individual=0, first=0, paused=0, longest=0, firstContact=0;
  b.events.subscribe(e=>{
    if(e.type==="damage" && e.amount>0 && e.sourceId!==null && b.store.units[e.sourceId].team===0)
      first ||= e.tick;
  });
  while(b.tick<165 && !first) {
    for(const u of archers) {
      u.control={untilTick:500,immuneUntilTick:0};
      if(b.tick>=start && (b.tick-start+1)*Math.abs(speed)<=360*20)
        u.x+=(reverse && b.tick>=start+40 ? -speed : speed)/20;
    }
    b.index.rebuild(b.store.units);
    b.step();
    assert(!b.fault && !b.events.diagnostics.failures);
    if(!firstContact && riders.some(u=>archers.some(v=>Math.hypot(u.x-v.x,u.y-v.y)<=30))) firstContact=b.tick;
    for(const u of riders) {
      const count=!u.moving && u.attackAt<0 && !u.movementWait && !u.chargeSpent ? (idle.get(u.id)??0)+1 : 0;
      idle.set(u.id,count);
      individual=Math.max(individual,count);
    }
    if(!firstContact && riders.filter(u=>u.moving).length<riders.length*.5) paused++;
    else paused=0;
    longest=Math.max(longest,paused);
  }
  return {first,firstContact,longest,individual};
}

function lostTarget() {
  const scene=cavalryScenario("K2");
  const b=new ArmyBattle({...scenarioSetup(scene),configuration:tested,
    armies:[scene.armies[0],prototypeArmy("red",[["archer",15,490,392],["archer",15,650,350]])]});
  for(let i=0;i<4;i++)b.step();
  const rider=b.store.units[0];
  const command=b.regimentalFormation.commands.get(rider.regimentId!)!;
  const old=command.targetSquad;
  assert(command.flankManeuver?.mountedApproach && old!==undefined);
  for(const u of b.store.units)if(u.squad===old)b.store.hurt(u,u.hp,b.time);
  b.step();
  assert(command.targetSquad!==old && command.targetSquad!==undefined);
  assert(command.flankManeuver?.mountedApproach && !command.waiting && !b.fault);
  assert(b.store.units.some(u=>u.team===0 && u.moving));
}
lostTarget();
assert.throws(()=>snapshotBattleConfiguration({...tested,rules:{...tested.rules,
  soldierAI:{...tested.rules.soldierAI!,intercept:false}}}),/rules.soldierAI/);
const stationary=cross(tested,0,0), baseline=cross(step08Trial,0,0);
if(tested===step0810ETrial || tested===step0810FTrial || tested===step0810HTrial || tested.rules.soldierAI?.mountedRecovery){
  assert(stationary.first>0 && stationary.first<=baseline.first && stationary.firstContact>0 &&
    stationary.firstContact<=baseline.firstContact && stationary.individual===0 && stationary.longest===0);
} else assert.deepEqual(baseline,stationary);
for(const speed of [35,55,70,-55])for(const start of [0,25,42]){
  const before=cross(step08Trial,speed,start),after=cross(tested,speed,start);
  console.log(JSON.stringify({speed,start,before,after}));
  assert(after.first>0 && after.first<=120 && after.longest===0 && after.individual<5);
}
for(const speed of [-55,55]){
  const after=cross(tested,speed,0,true);
  console.log(JSON.stringify({speed,reverse:true,after}));
  assert(after.first>0 && after.longest<5);
}

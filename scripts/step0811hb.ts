import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811HBTrial as trial,step0811GTrial as previous } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { createBattleKernel } from "../src/battle-core/kernel";
import { turnRetention,stopRetention } from "../src/battle-core/soldier-ai/charge-momentum";

assert.equal(trial.version,"v43-soldiers-20-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert(!previous.rules.soldierAI?.momentumRunup);
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,chargeWaves:undefined}}}));
const near=(v:number,w:number)=>assert(Math.abs(v-w)<1e-7,v+" vs "+w);
for(const [angle,value] of [[0,1],[15,1],[30,.95],[45,.85],[60,.7],[90,.4],[120,.15],[150,0],[180,0],[75,.55]])
  near(turnRetention(angle),value);
near(stopRetention(.175),.825);

const b=stressBattle(125,trial),u=b.store.units.find(v=>v.kind==="cavalry")!;
const {motion,charge,hz}=createBattleKernel(trial.rules);
const dt=1/hz,limit=trial.rules.balance.chargeRunup;
let ready=0;
b.events.subscribe(e=>{if(e.type==="chargeReady")ready++;});
function step(degrees:number,wanted=3,resolved=wanted){
  const a=degrees*Math.PI/180,x=Math.sin(a),y=-Math.cos(a);
  Object.assign(u,{prevX:450,prevY:500,x:450+x*resolved,y:500+y*resolved,
    moving:wanted>0,intendedTravel:{x:x*wanted,y:y*wanted}});
  motion.settleMotion([u],b.terrain,dt,0,b.events);
}
function run(){
  motion.resetChargeDistance(u);
  const before=ready;
  for(let i=0;i<22;i++)step(0);
  assert.equal(ready,before+1);
  assert(charge.canCharge(u,0,b.terrain));
}
run();
u.attackAt=.22;
for(let i=0;i<5;i++)step(0,0);
near(u.chargeDistance,limit);
u.attackAt=-1;
for(const value of [1,1,.9,.75,.55,.3,0,0]){
  step(0,0,5);
  near(u.chargeDistance,limit*value);
  assert.equal(charge.canCharge(u,0,b.terrain),value===1);
}
step(0,3,-3);
step(0,3,.5);
step(0,0,10);
near(u.chargeDistance,0);
step(0,2,9);
near(u.chargeDistance,2);
step(0,3,1.5);
near(u.chargeDistance,3.5);

motion.resetChargeDistance(u);
for(let i=0;i<10;i++)step(0);
step(15);
step(30);
near(u.chargeDistance,33*.95+3);
step(45);
near(u.chargeDistance,(33*.95+3)*.85/.95+3);
const before=u.chargeDistance;
step(45);
near(u.chargeDistance,before+3);
step(-135);
near(u.chargeDistance,3);
motion.resetChargeDistance(u);
step(179);
step(-179);
near(u.chargeDistance,6);
run();
step(90);
near(u.chargeDistance,limit*.4+3);
assert(!charge.canCharge(u,0,b.terrain));
u.coastingStep=true;
step(0);
near(u.chargeDistance,0);
u.coastingStep=false;
u.followThrough={first:1,until:6,remaining:10,heading:0};
step(0);
near(u.chargeDistance,0);
u.followThrough=undefined;
u.chargeSpent=true;
u.chargeReadyAt=999;
u.chargeGoal={x:450,y:300};
for(let i=1;i<=5;i++){
  u.chargeRound=i;
  run();
}
u.control={untilTick:3,immuneUntilTick:5};
step(0);
near(u.chargeDistance,0);
u.control=undefined;
step(90);
near(u.chargeDistance,0);
u.chargeGoal=undefined;
step(0);
near(u.chargeDistance,0);
assert(!b.events.diagnostics.failures);
console.log("H-B runup, turn, stall, windup, control and repeat charges passed");

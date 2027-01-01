import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811HFTrial, step0902StableTrial } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { clearThrust,prepared } from "../src/battle-core/soldier-ai/pike-interception";

const trial = process.env.STABLE46==="1" ? step0902StableTrial : step0811HFTrial;
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,soldierAI:{
  ...trial.rules.soldierAI!,breakthrough:undefined}}}));
function fixture(){
  const b=stressBattle(125,trial),units=b.store.units;
  for(const u of units)u.x=700;
  const [p,q]=units.filter(v=>v.team===1 && v.kind==="spearman");
  const [r,s]=units.filter(v=>!v.team && v.kind==="cavalry");
  const [a,c]=units.filter(v=>v.team===1 && v.meleeStyle==="shield");
  const brace={x:450,y:480,heading:Math.PI,brace:{heading:Math.PI,readyAt:0},cooldown:3};
  const run={x:450,y:503,heading:0,chargeArmed:true,chargeDistance:58,hp:150,cooldown:2};
  Object.assign(r,run);
  Object.assign(p,brace);
  const blocks:number[][]=[];
  b.events.subscribe(e=>{if(e.type==="chargeBlocked")blocks.push([e.sourceId!,e.targetId!]);});
  function step(t:number){
    b.index.rebuild(units);
    b.combat.tick(t/20,t);
    assert(!b.events.diagnostics.failures);
  }
  return {b,p,q,r,s,a,c,blocks,step,brace,run};
}
for(const mode of ["open","gap","two","closed","flank","rear","movement","control","away","warming"]){
  const {p,r,a,c,blocks,step}=fixture();
  if(mode==="gap" || mode==="two")Object.assign(a,{x:455,y:488});
  if(mode==="two")Object.assign(c,{x:445,y:496});
  if(mode==="closed")Object.assign(a,{x:450,y:489});
  if(mode==="flank")p.heading=Math.PI/2;
  if(mode==="rear")p.heading=0;
  if(mode==="away")r.heading=Math.PI;
  if(mode==="warming")p.brace!.readyAt=.1;
  if(mode==="movement")p.moving=true;
  if(mode==="control")p.control={untilTick:5,immuneUntilTick:10};
  if(mode==="two" || mode==="closed")assert(!clearThrust(p,r,[a,c],r.stats.radius));
  step(1);
  assert.equal(blocks.length,Number(mode==="open" || mode==="gap"),mode);
}
for(const reverse of [false,true]){
  const {b,p,r,s,run,step,blocks}=fixture();
  Object.assign(s,run,{x:462,y:500});
  if(reverse)Object.defineProperty(b.store,"units",{value:Object.freeze([...b.store.units].reverse())});
  step(1);
  assert.deepEqual(blocks,[[p.id,r.id]]);
  assert(!r.chargeArmed && !r.followThrough && !r.coast && r.chargeDistance===0);
  assert(!prepared(p,.35));
  step(7);
  assert.equal(blocks.length,1);
  assert(prepared(p,.4));
  step(8);
  assert.deepEqual(blocks,[[p.id,r.id],[p.id,s.id]]);
}
{
  const {p,q,r,brace,step,blocks}=fixture();
  Object.assign(q,brace,{x:460,y:481});
  step(1);step(2);
  assert.deepEqual(blocks,[[p.id,r.id]]);
}
console.log("H-F interception and rebrace passed");

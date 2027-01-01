import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811HETrial, step0902StableTrial } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
const trial = process.env.STABLE46==="1" ? step0902StableTrial : step0811HETrial;
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,soldierAI:{
  ...trial.rules.soldierAI!,momentumControl:undefined}}}));

function test(n:number,mode:string,reverse:boolean){
  const b=stressBattle(n,trial),units=b.store.units;
  const [a,c]=units.filter(v=>v.team===0 && v.kind==="cavalry");
  const [v,lock]=units.filter(v=>v.team===1 && v.kind==="cavalry");
  for(const u of units)u.x=650;
  Object.assign(v,{x:450,y:500,heading:Math.PI,hp:mode==="lethal"?1:200,cooldown:2});
  const armed={chargeDistance:58,chargeArmed:true,attackAt:.05,attackTarget:lock.id,hp:200,cooldown:2};
  Object.assign(a,armed,{x:450,y:513,heading:0});
  Object.assign(c,armed,mode==="opposed"?{x:450,y:487,heading:Math.PI}:{x:463,y:500,heading:-Math.PI/2});
  if(mode==="chain")Object.assign(v,armed,{heading:Math.PI,attackTarget:c.id});
  if(mode==="brace" && trial.rules.soldierAI?.pikeInterception) {v.x=480;c.x=493;}
  if(mode==="brace" || mode==="screened" || mode==="legacyScreen")Object.assign(units.find(s=>s.team===1 && s.kind==="spearman")!,
    {x:450,y:trial.rules.soldierAI?.pikeInterception && mode!=="legacyScreen" ? 490 : 499,heading:Math.PI,brace:{heading:Math.PI,readyAt:0}});
  if(mode==="late")c.attackAt=.1;
  const hits:number[][]=[],push:number[]=[],control:number[]=[],death:number[]=[],blocks:number[]=[];
  b.events.subscribe(e=>{
    if(e.type==="chargeImpact")hits.push([e.sourceId!,e.targetId!]);
    if(e.type==="chargeBlocked")blocks.push(e.targetId!);
    if(e.targetId!==v.id)return;
    if(e.type==="knockback")push.push(e.amount);
    if(e.type==="controlApplied")control.push(e.amount);
    if(e.type==="death")death.push(e.targetId);
  });
  if(reverse)Object.defineProperty(b.store,"units",{value:Object.freeze([...units].reverse())});
  b.index.rebuild(b.store.units);
  b.combat.tick(.05,1);
  if(mode==="screened" || mode==="legacyScreen"){
    // The cavalry at y=500 lies directly between the pike and the charger.
    assert(!blocks.includes(a.id) && hits.some(([id])=>id===a.id));
  }else if(mode==="brace"){
    assert(blocks.includes(a.id) && !hits.some(([id])=>id===a.id));
  }else{
    const expected=[[a.id,v.id]];
    if(mode!=="late")expected.push([c.id,v.id]);
    if(mode==="chain")expected.push([v.id,a.id]);
    assert.deepEqual(hits,expected);
    assert.equal(push.length,1);
    assert(push[0]<=trial.rules.balance.chargeKnockback+1e-8);
    if(mode==="opposed")assert(push[0]<1e-8);
    if(mode==="lethal")assert(death.length===1 && !control.length && v.hp===0);
    else assert.equal(control.length,1);
  }
  assert(!b.events.diagnostics.failures);
  return {hits,push,control,death,blocks,hp:v.hp,x:v.x,y:v.y};
}
for(const n of [125,250]){
  for(const mode of ["parallel","opposed","lethal","chain","brace","late"])
    assert.deepEqual(test(n,mode,true),test(n,mode,false));
  if(trial.rules.soldierAI?.pikeInterception)
    for(const mode of ["screened","legacyScreen"]) assert.deepEqual(test(n,mode,true),test(n,mode,false));
  const one=test(n,"late",false),two=test(n,"parallel",false);
  assert(Math.abs((200-one.hp)*2-(200-two.hp))<1e-7);
}
console.log("H-E passed");

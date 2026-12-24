import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { b1ReviewScenario } from "../src/idlearmy/data/v43-b1-review";
import { soldierAIProfiles,step07Trial,step0811GTrial,step0811FContactTrial,step0811FFastTrial,step0811FTrial,step0811ETrial,step0811CTrial,step0810HTrial,step0810GTrial,step0810FTrial,step0810ETrial,step0810DTrial,step0810CTrial,step0810BTrial,step089Trial, step088Trial, step087Trial,step086Trial,step08Trial,v43B1Trial } from "../src/idlearmy/data/v43-tactics";
import { cavalryScenario,type CavalryCase } from "../src/idlearmy/data/c3-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { createMovementRecovery } from "../src/battle-core/movement-recovery";
import { beginFollow,followStep,nextContact } from "../src/battle-core/charge-follow";
import { createCharge } from "../src/battle-core/charge";
import { createTiming } from "../src/battle-core/timing";

const testedTrial=process.env.PAIRED_FRONT==="sync" ? step0811GTrial : process.env.PAIRED_FRONT==="contact" ? step0811FContactTrial : process.env.PAIRED_FRONT==="fast" ? step0811FFastTrial : process.env.PAIRED_FRONT==="standard" ? step0811FTrial : process.env.FRONT_SCHEDULE ? step0811ETrial : process.env.MOUNTED_RECOVERY ? step0811CTrial : process.env.RECOVERY ? step0810HTrial : process.env.ALLOCATE ? step0810GTrial : process.env.WAVES ? step0810FTrial : process.env.LANES ? step0810ETrial : process.env.ENVELOP ? step0810DTrial : process.env.FRONT_RANK ? step0810CTrial : process.env.ARBITRATE ? step0810BTrial : process.env.DISTRIBUTE ? step089Trial : process.env.RETARGET ? step088Trial : process.env.PURSUIT ? step087Trial : process.env.TRACK ? step086Trial : process.env.STEP08 ? step08Trial : step07Trial;

function testScene(key:string,profile=testedTrial) {
  const scene = key==="T1"||key==="T2"||key==="T3"||key==="T4"||key==="T5"
    ? b1ReviewScenario(key) : cavalryScenario(key as CavalryCase);
  const armies=scene.armies.map(a=>({...a,progress:{...a.progress,formations:a.progress.formations.map(f=>
    ({...f,kind:f.kind==="infantry"?"swordsman":f.kind}))}})) as unknown as BattleScenario["armies"];
  return new ScenarioBattle(withBattleRules({...scene,armies},profile));
}

function match(key:string,profile=testedTrial) {
  const ctx=testScene(key,profile), b=ctx.battle, H=createHash("sha256");
  const victims=new Map<number,Set<number>>(),rounds=new Map<number,number>();
  let bowHits=0,doubles=0,blocks=0,standby=0,relief=0;
  b.events.subscribe(e=>{
    H.update(JSON.stringify([e.tick,e.type,e.sourceId,e.targetId,e.amount]));
    if(e.type==="damage" && e.amount>0 && e.sourceId!==null && e.targetId!==null && b.store.require(e.sourceId).kind==="cavalry" && b.store.require(e.targetId).kind==="archer")bowHits++;
    if(e.type==="chargeBlocked") blocks++;
    if(e.type!=="chargeImpact")return;
    assert(e.sourceId!==null && e.targetId!==null);
    if(profile===step0810FTrial || profile===step0810GTrial || profile===step0810HTrial || profile.rules.soldierAI?.mountedRecovery){
      const round=b.store.require(e.sourceId).chargeRound!;
      assert(round>=1);
      if(round!==rounds.get(e.sourceId)){
        assert.equal(round,(rounds.get(e.sourceId)??0)+1);
        rounds.set(e.sourceId,round);
        victims.delete(e.sourceId);
      }
    }
    const set=victims.get(e.sourceId)??new Set<number>();
    assert(!set.has(e.targetId) && set.size<2);
    set.add(e.targetId);
    victims.set(e.sourceId,set);
    if(set.size===2)doubles++;
  });
  while(b.acceptsCommands && b.tick<2400) {
    ctx.advance();
    for(const c of b.regimentalFormation.commands.values()){
      if(c.standby)standby++;
      if(c.reliefTarget!==undefined)relief++;
    }
    H.update(JSON.stringify(b.store.units.map(u=>[u.x,u.y,u.hp,u.target,u.attackAt,u.chargeSpent])));
  }
  assert(b.result && !b.fault && !b.events.diagnostics.failures);
  ctx.dispose();
  return {key,version:profile.version,ticks:b.tick,end:b.result.reason,riders:victims.size,bowHits,doubles,blocks,standby,relief,digest:H.digest("hex")};
}

function probes() {
  const ctx=testScene("T1"),b=ctx.battle,r=testedTrial.rules;
  const rider=b.store.units.find(u=>u.kind==="cavalry" && u.team===0)!;
  const [first,second,third]=b.store.units.filter(u=>u.team===1 && u.kind==="infantry");
  const {index,terrain}=b;
  const reset=()=>{
    Object.assign(rider,{x:450,y:500,prevX:450,prevY:500,heading:0,hp:50,chargeSpent:true});
    Object.assign(first,{x:450,y:489,hp:0});
    Object.assign(second,{x:450,y:485,hp:20});
    Object.assign(third,{x:450,y:466,hp:20});
    index.rebuild([rider,first,second,third]);
    beginFollow(rider,first,50,r,12);
  };
  reset();
  assert(!followStep(rider,57,r,terrain,index));
  assert(followStep(rider,56,r,terrain,index));
  assert.equal(nextContact(rider,index,terrain,r),second);
  reset();
  first.hp=10;
  index.rebuild([rider,first,second,third]);
  if(followStep(rider,51,r,terrain,index))assert.equal(nextContact(rider,index,terrain,r),undefined);
  reset();
  rider.heading=Math.PI/2;
  assert(!followStep(rider,51,r,terrain,index));
  const charge=createCharge(r,createTiming(r));
  for(const t of [1,10,511,1200]){
    second.control=undefined;
    assert(charge.stagger(rider,second,.15,t/20,b.events,3));
    assert.equal(second.control!.untilTick,t+3);
    assert(!charge.stagger(rider,second,.15,(t+1)/20,b.events,3));
  }
  const recovery=createMovementRecovery(r);
  const foot=b.store.units.find(u=>u.team===0 && u.kind==="infantry")!;
  Object.assign(foot,{x:450,y:600,attackAt:-1});
  index.rebuild([foot]);
  for(let t=0;t<=10;t++)assert.equal(recovery.recoverBlockedMovement(foot,{x:450,y:540},index,terrain,t/20),t===10);
  ctx.dispose();
}
// Exercise real combat resolution, including the pike check between contacts.
function collisions(braced:boolean) {
  const ctx=testScene("T1"), b=ctx.battle,U=b.store.units;
  const u=U.find(v=>v.team===0 && v.kind==="cavalry")!;
  const a=U.find(v=>v.team===1 && v.meleeStyle==="sword")!;
  const p=U.find(v=>v.team===1 && v.kind==="spearman")!;
  Object.assign(u,{x:450,y:500,heading:0,chargeDistance:58,chargeArmed:true,attackAt:.05,attackTarget:a.id,cooldown:2});
  Object.assign(a,{x:450,y:488,hp:1});
  Object.assign(p,{x:450,y:474,heading:Math.PI,brace:braced?{heading:Math.PI,readyAt:0}:undefined});
  const impacts:number[]=[],blocks:number[]=[];
  b.events.subscribe(e=>{
    if(e.type==="chargeImpact"&&e.sourceId===u.id) impacts.push(e.targetId!);
    if(e.type==="chargeBlocked"&&e.targetId===u.id) blocks.push(e.sourceId!);
  });
  const hp=p.hp;
  b.index.rebuild([u,a,p]);
  b.combat.tick(.05,1);
  assert.deepEqual(impacts,[a.id]);
  assert(u.chargeSpent && u.followThrough);
  for(let tick=2;tick<=7 && u.followThrough;tick++){
    u.prevX=u.x;u.prevY=u.y;
    assert(followStep(u,tick,testedTrial.rules,b.terrain,b.index));
    b.index.rebuild([u,p]);
    b.combat.tick(tick/20,tick);
  }
  assert.equal(u.followThrough,undefined);
  if(braced){
    assert.deepEqual(blocks,[p.id]);
    assert.equal(p.hp,hp);
    assert.deepEqual(impacts,[a.id]);
  } else {
    assert.deepEqual(impacts,[a.id,p.id]);
    assert.equal(blocks.length,0);
    const expected=(u.stats.damage+30)*.75*(1-p.stats.armor);
    assert(Math.abs(hp-p.hp-expected)<1e-6);
  }
  ctx.dispose();
}
function lastEnemy(){
  const ctx=testScene("T2"),b=ctx.battle;
  const red=b.store.units.filter(u=>u.team===1);
  for(const u of red.slice(1))b.store.hurt(u,u.hp,0);
  ctx.advance();
  const active=()=>b.store.units.filter(u=>u.hp>0&&u.team===0&&!b.regimentalFormation.commands.get(u.regimentId!)?.standby);
  assert.equal(new Set(active().map(u=>u.squad)).size,1);
  const owner=active()[0].squad;
  for(const u of active())b.store.hurt(u,u.hp,b.time);
  ctx.advance();
  assert(active().length>0 && active()[0].squad!==owner);
  while(b.acceptsCommands && b.tick<600) ctx.advance();
  assert.equal(b.result?.reason,"elimination");
  ctx.dispose();
}
function coordination(){
  const ctx=testScene("T1"), b=ctx.battle, units=b.store.units;
  const bow=units.find(u=>u.team===0 && u.kind==="archer")!;
  const [near,far]=units.filter(u=>u.team===1 && u.meleeStyle==="sword");
  Object.assign(bow,{x:490,y:530,heading:0,target:far.id,cooldown:0});
  Object.assign(near,{x:490,y:517,heading:Math.PI});
  Object.assign(far,{x:490,y:437});
  ctx.advance();
  assert.equal(bow.attackTarget,near.id);
  assert(bow.attackAt>0);
  Object.assign(far,{x:490,y:519,attackTarget:bow.id,attackAt:b.time+.3});
  ctx.advance();
  assert.equal(bow.attackTarget,near.id);
  ctx.dispose();
}
function protectLine(){
  const ctx=testScene("T1"),b=ctx.battle,units=b.store.units;
  const spear=units.find(u=>u.team===0 && u.kind==="spearman")!;
  const shield=units.find(u=>u.team===0 && u.meleeStyle==="shield")!;
  const rider=units.find(u=>u.team===1 && u.kind==="cavalry")!;
  const foot=units.find(u=>u.team===1 && u.meleeStyle==="sword")!;
  Object.assign(spear,{x:480,y:550,heading:0,target:foot.id,attackTarget:foot.id,attackAt:.05,cooldown:.9});
  Object.assign(foot,{x:484,y:531,heading:Math.PI});
  Object.assign(rider,{x:480,y:480,heading:Math.PI,chargeHeading:Math.PI,chargeDistance:58,chargeArmed:true});
  b.store.hurt(shield,shield.hp,0);
  const prior=foot.hp;
  ctx.advance();
  assert(foot.hp<prior && spear.attackAt<0);
  ctx.advance();
  assert(spear.preparingPike && spear.target===rider.id && spear.attackAt<0);
  ctx.dispose();
}
coordination();
protectLine();
collisions(true);
collisions(false);
lastEnemy();
probes();
for(const cfg of [v43B1Trial,...soldierAIProfiles.slice(0,-1),testedTrial]){
  for(const key of cfg===testedTrial||cfg===v43B1Trial?["T1","T2","T3","T4","T5","K1","K2","K3","K4","K5","K6"]:["T1"]){
    const row=match(key,cfg);
    assert.deepEqual(match(key,cfg),row);
    console.log(JSON.stringify(row));
  }
}

import assert from "node:assert/strict";
import { MovementArbiter, reservationTicks } from "../src/battle-core/soldier-ai/soldier-ai";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { scenarioSetup } from "../src/idlearmy/battle/scenario";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { step089Trial, step0810BTrial as trial } from "../src/idlearmy/data/v43-tactics";

const battle=(configuration=trial)=>new ArmyBattle({...scenarioSetup(cavalryScenario("K4")),configuration});
assert.equal(trial.version,"v43-soldiers-7-111111");
assert.equal(sandboxConfiguration(trial.version,trial.rulesVersion).configuration,trial);
assert.throws(()=>sandboxConfiguration(trial.version,step089Trial.rulesVersion));
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,distribution:undefined}}}));
assert.equal(battle(step089Trial).describeMovement(),undefined);

function race(sign:number) {
  const {store,terrain}=battle();
  const a=store.units[0], b=store.units.find(u=>u.team===a.team && u.squad!==a.squad)!;
  const enemy=store.units.find(u=>u.team!==a.team)!;
  const point={x:450,y:510};
  Object.assign(a,{x:450-30*sign,y:510});
  Object.assign(b,{x:450+30*sign,y:510});
  const arb=new MovementArbiter();
  const fill={task:"fill",claim:{kind:"fill",point,target:enemy.id}} as const;
  arb.begin(1);
  for(const u of sign===1?[b,a]:[a,b]) arb.propose(u,5,[{task:"march"},fill]);
  arb.propose(enemy,5,[{task:"attack",claim:{kind:"attack",point}}]);
  arb.resolve(store,terrain);
  const old=arb.inspect();
  assert.equal(old.filter(d=>d.slot).length,2);
  assert.equal(old.find(d=>d.id===b.id)?.blocker,a.id);
  assert(Object.isFrozen(old.find(d=>d.id===a.id)?.slot?.point));
  assert(!arb.commit(b.id) && arb.commit(a.id) && !arb.commit(a.id));
  a.hp=0;
  b.thinkAt=99;
  arb.afterCombat(store,()=>false);
  assert.equal(b.thinkAt,0);
  assert(!arb.inspect().find(d=>d.id===a.id)?.slot);
  arb.begin(2);
  arb.propose(b,5,[fill]);
  arb.resolve(store,terrain);
  assert.equal(arb.inspect()[0].slot?.owner,b.id);
  arb.replace(b.id,"defense");
  assert(!arb.commit(b.id) && !arb.inspect()[0].slot);
  arb.begin(3);
  arb.propose(b,5,[fill,{task:"safety"},{task:"windup"}]);
  arb.resolve(store,terrain);
  assert.equal(arb.task(b.id),"safety");
  assert(!arb.commit(b.id));
  arb.begin(4);
  arb.propose(b,5,[fill]);
  arb.resolve(store,terrain);
  enemy.hp=0;
  arb.afterCombat(store,()=>false);
  assert(!arb.inspect()[0].slot);
  return a.id;
}
assert.equal(race(1),race(-1));
{
  const {store,terrain}=battle(), u=store.units[0];
  const arb=new MovementArbiter();
  for(const kind of Object.keys(reservationTicks) as (keyof typeof reservationTicks)[]) {
    for(let i=0;i<=reservationTicks[kind];i++) {
      arb.begin(i);
      arb.propose(u,5,[{task:"fill",claim:{kind,point:{x:450,y:510}}}]);
      arb.resolve(store,terrain);
      assert.equal(!!arb.inspect()[0].slot,i<reservationTicks[kind]);
    }
  }
}
const left=battle(),right=battle();
let slots=0;
while(left.acceptsCommands && left.tick<600) {
  left.step();
  const rows=left.describeMovement()!;
  assert(rows.every(r=>r.moves<=1 && r.tick===left.tick));
  slots+=rows.filter(r=>r.slot).length;
  right.step();
}
assert(left.result && !left.fault && !right.fault);
assert.deepEqual(left.store.units,right.store.units);
assert.deepEqual(left.describeMovement(),right.describeMovement());
assert(slots>0);
console.log({ticks:left.tick,slots});

// A push towards the goal earns no time. A real step renews the claim, but
// returning over the same two units of ground does not renew it again.
{
  const {store,terrain}=battle(), u=store.units[0];
  const arb=new MovementArbiter();
  const move=(tick:number,start:number,end:number,aim:number)=>{
    Object.assign(u,{prevX:start,prevY:510,x:start,y:510,moving:true,intendedTravel:{x:aim,y:0}});
    arb.begin(tick);
    arb.propose(u,5,[{task:"fill",claim:{kind:"fill",point:{x:450,y:510}}}]);
    arb.resolve(store,terrain);
    assert(arb.commit(u.id));
    u.x=end;
    arb.settle(store);
    return arb.inspect()[0].slot!.until;
  };
  assert.equal(move(1,420,422,0),9);
  assert.equal(move(2,422,424,2),10);
  assert.equal(move(3,424,422,-2),10);
  assert.equal(move(4,422,424,2),10);
  arb.afterCombat(store,()=>true);
  assert(!arb.inspect()[0].slot);
}
{
  const {store,terrain}=battle(), [a,b]=store.units;
  const arb=new MovementArbiter();
  arb.begin(1);
  arb.propose(a,5,[{task:"flank",claim:{kind:"flank",point:{x:450,y:510}}}]);
  arb.propose(b,6,[{task:"attack",claim:{kind:"attack",point:{x:460,y:510}}}]);
  arb.resolve(store,terrain);
  assert.equal(arb.inspect()[0].blocker,b.id);
  arb.begin(2);
  arb.propose(a,5,[{task:"fill",claim:{kind:"fill",point:{x:-200,y:510}}}]);
  arb.resolve(store,terrain);
  assert.equal(arb.inspect()[0].reason,"invalid");
}

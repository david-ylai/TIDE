import assert from "node:assert/strict";
import { recheckCorridor } from "../src/battle-core/soldier-ai/cavalry-ai";
import { BattleRecovery } from "../src/battle-core/soldier-ai/battle-recovery";
import type { Soldier } from "../src/battle-core/domain";
import type { SoldierStore } from "../src/battle-core/soldier-store";
import type { BattleTerrain } from "../src/battle-core/terrain";
import type { SquadPosition } from "../src/battle-core/squad-tactics";
import type { RegimentCommand } from "../src/battle-core/regiment-formation";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { step0811CTrial as trial,step0810HTrial as previous } from "../src/idlearmy/data/v43-tactics";

const ticks=[1,2,3,4,5,6,7];
const due=(coordinated:boolean)=>ticks.filter(i=>recheckCorridor(i/20,0,.05,coordinated));
assert.deepEqual(due(false),[4,5,6,7]);
assert.deepEqual(due(true),[4,7]);
assert(recheckCorridor(.25,.2,.05,true));
assert(!recheckCorridor(.25,.25,.05,true));

function fixture(coordinated=true){
  const units=[0,1].map(id=>({id,squad:id,team:id,kind:"cavalry",regimentId:String(id),
    x:id*150,y:30,hp:50,stats:{radius:6,speed:70,range:12},chargeDistance:58,chargeArmed:true,
    attackAt:-1,target:-1,thinkAt:2,movementWait:"body"} as Soldier));
  const groups=units.map(u=>({x:u.x,y:u.y,squad:{id:u.id,team:u.team,members:[u.id]},living:[u]} as SquadPosition));
  const cmd={targetSquad:1,flankManeuver:{phase:"march",mountedApproach:true}} as RegimentCommand;
  const commands=new Map([["0",cmd]]);
  const terrain={navigation:{revision:0},canMove:()=>true,attackRange:()=>12} as unknown as BattleTerrain;
  const store={get:(id:number)=>units[id]} as unknown as SoldierStore;
  const rec=new BattleRecovery(coordinated);
  function update(tick:number,control=false){
    rec.update(groups,commands,undefined,store,terrain,tick,tick/20,undefined,()=>control,()=>false);
    return rec.inspect(0)!;
  }
  return {update,cmd,u:units[0],groups};
}
{
  const {update,u}=fixture();
  for(const i of ticks.slice(0,6)){
    const w=update(i);
    assert.equal(w.idle,i);
    assert.equal(w.wait,"mounted-approach");
    assert.equal(u.thinkAt,2);
  }
  const last=update(7);
  assert.equal(last.stage,3);
  assert.equal(last.wait,undefined);
  assert.equal(u.thinkAt,0);
  assert.equal(u.chargeDistance,58);
}
{
  const a=fixture(false);
  a.update(1);
  assert.equal(a.update(2).stage,1);
  const b=fixture();
  b.update(1);
  b.groups[1].living=[];
  assert.equal(b.update(2).stage,1);
  const c=fixture();
  c.cmd.flankManeuver=undefined;
  c.cmd.mountedContact={until:.1,retainMarch:true,forward:{x:1,y:0},rejoin:true};
  assert.equal(c.update(1).wait,"mounted-approach");
  assert.equal(c.update(2).stage,1);
  const d=fixture();
  assert.equal(d.update(1,true).wait,"control");
  d.u.chargeSpent=true;
  assert.equal(d.update(2).wait,undefined);
  const e=fixture();
  e.u.attackAt=.2;e.u.attackTarget=1;
  assert.equal(e.update(1).wait,"windup");
}
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,battleRecovery:undefined}}}));
const scene=withBattleRules(cavalryScenario("K4"),trial);
assert.throws(()=>new ScenarioBattle({...scene,rulesVersion:previous.rulesVersion}));
const sim=new ScenarioBattle(scene);
while(sim.battle.acceptsCommands && sim.battle.tick<2400)sim.advance();
const replay=new ScenarioBattle(sim.replayRecord().input);
while(replay.battle.acceptsCommands && replay.battle.tick<2400)replay.advance();
assert.equal(sim.summary().reason,"elimination");
assert.deepEqual(replay.summary(),sim.summary());
assert.equal(sim.battle.exportAI("json"),replay.battle.exportAI("json"));
sim.dispose();
replay.dispose();

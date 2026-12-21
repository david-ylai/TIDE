// Headless V4.X integration. H and I intentionally share the same replay rules.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contactQuery } from "../src/battle-core/soldier-ai/contact-query";
import type { SquadPosition } from "../src/battle-core/squad-tactics";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { step0810HTrial as trial,step0810GTrial } from "../src/idlearmy/data/v43-tactics";

const scene=withBattleRules(cavalryScenario("K4"),trial);
assert.throws(()=>new ScenarioBattle({...scene,configurationVersion:"missing"}));
assert.throws(()=>new ScenarioBattle({...scene,rulesVersion:step0810GTrial.rulesVersion}));
assert.throws(()=>validateConfiguration({...trial,rules:{...trial.rules,
  soldierAI:{...trial.rules.soldierAI!,armyAllocation:undefined}}}));

const run=new ScenarioBattle(scene);
const {battle:b}=run;
const [source]=b.store.units;
const enemy=b.store.units.find(u=>u.team!==source.team)!;
const range=b.terrain.attackRange(source);
for(const delta of [-.0001,0,.0001,500]){
  const target={...enemy,x:source.x+range+enemy.stats.radius+delta,y:source.y};
  const p={living:[target]} as SquadPosition;
  const contact=contactQuery([p],b.terrain);
  for(const threat of [false,true]){
    const d=Math.hypot(source.x-target.x,source.y-target.y);
    const reach=threat?source.stats.speed*.75+source.stats.range:range;
    const legal=threat?b.terrain.canMove(source,target,source.stats.radius):
      b.terrain.canAttack(source,target,source.kind==="archer");
    assert.equal(contact(source,p,false,threat),d<=reach+target.stats.radius && legal);
    assert(contact({...source,attackTarget:target.id},p,true,threat));
  }
}
assert.equal(b.hz,20);
const selected=b.store.units.find(u=>u.kind==="cavalry")!;
let maxIdle=0;
while(b.acceptsCommands && b.tick<2400){
  run.advance();
  const view=b.observeSoldier(selected.id);
  if(view && selected.hp>0 && !view.recovery?.wait)maxIdle=Math.max(maxIdle,view.recovery?.idle??0);
  for(const d of b.describeMovement()??[]){
    assert(d.moves<=1);
    if(d.slot){
      assert(d.slot.until>b.tick);
      assert(b.store.require(d.slot.owner).hp>0);
      if(d.slot.target!==undefined)assert(b.store.require(d.slot.target).hp>0);
    }
  }
}
const record=run.replayRecord();
assert.equal(record.summary.status,"settled");
assert.equal(record.summary.reason,"elimination");
const replay=new ScenarioBattle(record.input);
while(replay.battle.acceptsCommands && replay.battle.tick<2400)replay.advance();
assert.deepEqual(replay.summary(),record.summary);
assert.equal(replay.battle.exportAI("json"),b.exportAI("json"));
console.log({scene:"K4",ticks:b.tick,selected:selected.id,maxIdle});
run.dispose();
replay.dispose();

// Optional comparison against a fresh RECOVERY=1 step08 run from commit e0f1c9b.
if(process.argv.length>2){
  assert.equal(process.argv.length,4);
  const load=(file:string)=>readFileSync(file,"utf8").trim().split("\n").map(line=>{
    const row=JSON.parse(line);
    assert.match(row.digest,/^[a-f0-9]{64}$/);
    delete row.ms;
    delete row.p95;
    return row;
  });
  const before=load(process.argv[2]),after=load(process.argv[3]);
  assert.equal(new Set(before.map(row=>row.name)).size,32);
  assert.equal(before.length,32);
  assert.deepEqual(after,before);
  console.log("32 deployments match H");
}

import assert from "node:assert/strict";
import { angleDelta } from "../src/battle-core/movement-policy";
import { rollingTurn } from "../src/battle-core/soldier-ai/rolling-turn";
import { step0902ReentryTrial as before, step0902TurnTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-30-111111");
assert.equal(before.rules.soldierAI?.rollingTurn, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, mountedReentry: undefined,
} } }));

const limit = next.rules.balance.facingTurnRate / next.rules.balance.hz;
const rad = Math.PI / 180;
const plan = (goal: number, bearing = 0, previous?: number) =>
  rollingTurn({ squad: 0, bearing, previous }, 0, goal, 4.6, limit);
assert.equal(plan(0).step, 4.6);
assert(plan(70*rad).step > 0 && plan(70*rad).step < 4.6);
assert.equal(plan(Math.PI).step, 0);
assert(plan(-179*rad, 1).heading > 0);
assert(plan(160*rad, 1, -1).heading < 0);
assert(plan(110*rad, 1, -1).heading > 0);
for (const side of [-1, 1]) {
  for (let degrees=0; degrees<=180; degrees++) {
    const goal=side*degrees*rad;
    const p=plan(goal, side);
    assert(p.step >= 0 && p.step <= 4.6);
    if (!p.step) continue;
    assert(Math.abs(p.heading) <= limit + 1e-10);
    // Even for the nearest possible waypoint (distance == step budget),
    // no rolling motion may increase the remaining distance.
    assert(Math.hypot(4.6*Math.sin(goal)-p.step*Math.sin(p.heading),
      4.6*Math.cos(goal)-p.step*Math.cos(p.heading)) < 4.6);
  }
}

const old=fixedBattle("G7",43,before);
const battle=fixedBattle("G7",43,next);
const snapshot=(b:typeof battle)=>b.store.units.map(u=>
  [u.hp,u.x,u.y,u.heading,u.target,u.chargeSpent,u.chargeRound,u.chargeArmed]);
const hits=new Map<number,number>();
battle.events.subscribe(e=>{
  if(e.type!=="damage" || e.amount<=0 || e.tick<=76 || e.sourceId===null || e.targetId===null)return;
  if(battle.store.units[e.targetId].squad!==9 && !hits.has(e.sourceId))hits.set(e.sourceId,e.tick);
});
let turns=0;
while(battle.acceptsCommands && battle.tick<156){
  const headings=battle.store.units.map(u=>u.heading);
  battle.step();
  if(battle.tick<=70){
    old.step();
    assert.deepEqual(snapshot(battle),snapshot(old));
  }
  for(const u of battle.store.units){
    if(!u.mountedTurn?.active)continue;
    assert.equal(u.kind,"cavalry");
    assert(battle.tick>70);
    assert(Math.abs(angleDelta(u.heading,headings[u.id]))<=limit+1e-8);
    if(u.moving && Math.abs(angleDelta(u.heading,headings[u.id]))>.1)turns++;
  }
}
assert(!battle.fault && !battle.events.diagnostics.failures && turns>0);
for(const id of [265,271])assert(hits.has(id), "Missing G7 follow-up hit for "+id);
console.log("V30 profile, mirrored approach, turn continuity, wedge and G7 follow-up passed",turns,hits.get(265),hits.get(271));

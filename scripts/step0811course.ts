import assert from "node:assert/strict";
import { stressBattle } from "./soldier-stress";
import { step0811CourseTrial as next,step0811CoordTrial as previous } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";

assert.equal(sandboxConfiguration(next.version,next.rulesVersion).configuration,next);
assert.throws(()=>validateConfiguration({...next,rules:{...next.rules,soldierAI:{
  ...next.rules.soldierAI!,coordinatedPursuit:undefined}}}));
for(const config of [previous,next]){
  const battle=stressBattle(125,config);
  for(const team of [0,1]){
    const p=battle.store.units.find(u=>u.team===team&&u.kind==="spearman")!;
    const view=battle.view.store.units[p.id];
    const old=p.heading;
    const brace=p.brace;
    p.moving=true;
    p.intendedTravel={x:0,y:team?-2:2};
    assert.equal(Math.sign(Math.cos(view.heading)),(team?1:-1)*(config===next?1:-1));
    assert.equal(p.heading,old);
    assert.equal(p.brace,brace);
    p.attackAt=1;
    assert.equal(view.heading,old);
    p.attackAt=-1;
    p.moving=false;
    assert.equal(view.heading,old);
  }
}
console.log("Course version, opposing spear directions, attack and brace independence passed");

import assert from "node:assert/strict";
import { SiegeGate } from "../src/battle-core/soldier-ai/siege-gate";
const base={tick:0,landed:0,remainingClimbers:10,passableBreach:false,gateDestroyed:false,
  otherBreachPossible:false,emptyWallCounts:false,recheckLandedDuringDelay:true};
for(const [size,n] of [["small",5],["normal",10],["large",20]] as const){
  const g=new SiegeGate(size,[1,2,3,4,5,6]);
  const facts={...base,landed:n,remainingClimbers:n};
  for(const id of [1,2,3,3,99])g.recordAttackerKill(id);
  assert.equal(g.update(facts).wallKills,3);
  assert(!g.update({...facts,tick:20}).open);
  g.recordAttackerKill(4);
  assert(!g.update({...facts,tick:21,landed:n-1}).open);
  assert(!g.update({...facts,tick:22}).open);
  assert(!g.update({...facts,tick:41}).open);
  assert.equal(g.update({...facts,tick:42}).reason,"climb");
  assert(g.update({...base,tick:43}).open);
}
const g=new SiegeGate("normal",[1]);
g.recordAttackerKill(1);
const few={...base,remainingClimbers:9};
assert(!g.update(base).preparingSortie);
assert(g.update({...few,tick:1}).preparingSortie);
assert(!g.update({...few,tick:40,otherBreachPossible:true}).preparingSortie);
assert(g.update({...few,tick:41}).preparingSortie);
assert(!g.update({...few,tick:80}).open);
assert(g.update({...few,tick:81}).sortie);
assert.equal(g.defenderOrder("archer",true),"support");
assert.equal(g.defenderOrder("archer",false),"follow");
assert.equal(g.defenderOrder("spearman",true),"advance");
assert(g.update({...base,tick:82}).releaseCavalry);
const h=new SiegeGate("large",[]);
const breach=h.update({...base,passableBreach:true});
assert(breach.releaseCavalry && !breach.open && !breach.preparingSortie);
assert.equal(h.update({...base,tick:1,gateDestroyed:true}).reason,"destroyed");
console.log("09.01-D wall roster, thresholds, delay, interruption, sortie and breach passed");

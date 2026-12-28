import assert from "node:assert/strict";
import { SiegeGate, type GateFacts } from "../src/battle-core/soldier-ai/siege-gate";

const walls = [{id:"a",length:12},{id:"b",length:18},{id:"c",length:70}];
const frame = (tick: number): GateFacts => ({
  tick, footOnWall: new Map(), defended: new Set(), collapsed: new Set(),
  gateDestroyed:false, passableBreach:false, breakthroughPossible:true, combatPossible:false
});
const six = new Map([[1,"a"],[2,"a"],[3,"a"],[4,"b"],[5,"b"],[6,"b"]]);
for (const [initial, required] of [[1,1],[10,4],[11,5],[16,7],[500,200]]) {
  const gate = new SiegeGate(initial,walls);
  assert.equal(gate.required,required);
  const soldiers = new Map<number,string>();
  for (let i=1; i<required; i++) soldiers.set(i,"a");
  assert(!gate.update({...frame(0),footOnWall:soldiers}).open);
  soldiers.set(required,"a");
  assert.equal(gate.update({...frame(1),footOnWall:soldiers,defended:new Set(["a"])}).reason,"climb");
  assert(gate.update(frame(2)).open);
}

const g = new SiegeGate(100,walls);
for (let tick=0;tick<=41;tick++) {
  const defended = new Set(tick===20 ? ["b"] : []);
  const r = g.update({...frame(tick),footOnWall:six,defended});
  assert.equal(r.heldLength, tick<20 ? 0 : tick<41 ? 12 : 30);
  assert.equal(r.open,tick===41);
}
const lost = g.update(frame(42));
assert.equal(lost.reason,"control");
assert.equal(lost.controlled.size,0);
assert.throws(()=>g.update(frame(42)));

const broken = new SiegeGate(100,walls);
for (let t=0;t<=21;t++) {
  const r = broken.update({...frame(t),footOnWall:six,collapsed:new Set(["b","c"]),passableBreach:true});
  assert.equal(r.landed,3);
  assert(!r.open && r.releaseCavalry && !r.preparingSortie);
}
assert.equal(broken.update({...frame(22),gateDestroyed:true}).reason,"destroyed");

const h = new SiegeGate(50,[]);
for (let tick=0;tick<=121;tick++) {
  const r = h.update({...frame(tick), breakthroughPossible:tick===39, combatPossible:tick===80});
  assert.equal(r.preparingSortie,tick!==39 && tick!==80 && tick<121);
  assert.equal(r.sortie,tick===121);
}
assert.equal(h.defenderOrder("archer",true),"support");
assert.equal(h.defenderOrder("archer",false),"follow");
assert.equal(h.defenderOrder("spearman",true),"advance");
assert(h.update(frame(122)).open);
assert.throws(()=>new SiegeGate(20,[walls[0],walls[0]]));
console.log("09.01-D/F.2 gate, control, breach, permanent opening and sortie passed");

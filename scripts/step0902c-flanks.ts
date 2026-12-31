import assert from "node:assert/strict";
import { fixedBattle } from "./step08-scenes";
import { step0902BowTrial as config } from "../src/idlearmy/data/v43-tactics";
import { bowCorrection } from "../src/battle-core/soldier-ai/bow-approach";
import { DynamicTargeting } from "../src/battle-core/soldier-ai/dynamic-targeting";

for (const team of [0,1]) {
  const b = fixedBattle("G3", 43, config);
  const units = b.store.units;
  const u = units.find(v => v.team === team && v.kind === "archer")!;
  const rider = units.find(v => v.team !== team && v.kind === "cavalry")!;
  const other = units.find(v => v.team !== team && v.kind === "archer")!;
  const sign = team ? 1 : -1;
  Object.assign(u, { x: 400, y: 400, cooldown: 0, heading: team ? Math.PI : 0, target: other.id });
  Object.assign(rider, { x: 400, y: 400 + 70 * sign, chargeArmed: true, target: u.id });
  Object.assign(other, { x: 440, y: 400 + 70 * sign });
  b.index.rebuild([u, rider, other]);
  const ai = new DynamicTargeting(config.rules);
  u.attackTarget = other.id;
  u.attackAt = 1;
  ai.update(u,b.store,b.index,b.terrain,0,0);
  assert.equal(u.target,other.id);
  u.attackAt = -1;
  ai.update(u,b.store,b.index,b.terrain,0,0);
  assert.equal(u.target,rider.id);

  const r = u.stats.radius;
  const trail = [{x:400+r, y:400}, {x:400-2*r,y:400}, {x:400,y:400}];
  const opening = bowCorrection(u, trail, r, 0, () => rider, (x,y) => x < 0 && y*sign > 0);
  assert(opening?.travel && -Math.cos(opening.heading)*sign > 0);
  assert.equal(bowCorrection(u,trail,r,0,()=>rider,()=>false)?.travel,false);
  assert.equal(bowCorrection(u,trail,r,0,()=>undefined,()=>true),undefined);
  assert.equal(bowCorrection(u,trail.slice(-1),r,0,()=>rider,()=>true),undefined);
}

for (const team of [0,1]) for (const count of [1, 3]) {
  const b = fixedBattle("G3", 43, config);
  const units = b.store.units;
  const first = units.find(u => u.team === team && u.kind === "archer")!;
  const enemy = units.find(u => u.team !== team && u.kind === "archer")!;
  const rear = units.filter(u => u.squad === first.squad)
    .sort((a,b) => team ? a.y-b.y : b.y-a.y).slice(0,count);
  for (const u of units) if (u !== enemy && !rear.includes(u)) b.store.hurt(u,u.hp,0);
  const gap = Math.min(...rear.map(u => Math.hypot(enemy.x-u.x,enemy.y-u.y)));
  assert(gap > first.stats.range + enemy.stats.radius);
  const start = rear.map(u => ({x:u.x,y:u.y}));
  let shot = 0;
  b.events.subscribe(e => {
    if (!shot && e.type === "attackStarted" && e.targetId === enemy.id && rear.some(u=>u.id===e.sourceId))
      shot = e.tick;
  });
  while (!shot && b.acceptsCommands && b.tick < 600) b.step();
  assert(shot && !b.fault && !b.events.diagnostics.failures);
  assert(rear.some((u,i)=>Math.hypot(u.x-start[i].x,u.y-start[i].y)>u.stats.radius));
  console.log({team,count,gap:Math.round(gap),shot});
}

import { bowGaps } from "../src/battle-core/soldier-ai/bow-slots";
import assert from "node:assert/strict";
import { step0902BowTrial as before, step0902SlotsTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-42-111111");
assert.equal(before.rules.soldierAI?.bowSlots, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, bowApproach: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

function replay(config: typeof next) {
  const b = fixedBattle("G3", 43, config);
  const units = b.store.units;
  const tracks = [226, 235].map(id => {
    const u = units[id];
    assert.equal(u.kind, "archer");
    return { u, path: [] as { x: number; y: number }[], loops: 0, idle: 0, shots: [] as number[] };
  });
  let shots = 0, illegal = 0, cavalry = 0, afterLoss = 0;
  const losses = new Set<number>();
  b.events.subscribe(e => {
    const v = e.targetId === null ? undefined : b.store.get(e.targetId);
    if (e.type === "death" && v?.kind === "archer") losses.add(v.squad);
    if (e.type !== "attackStarted" || e.sourceId === null) return;
    const u = units[e.sourceId];
    if (u.kind !== "archer") return;
    shots++;
    if (!v || v.team === u.team || v.hp <= 0 || !b.terrain.canAttack(u, v, true) ||
        Math.hypot(v.x-u.x,v.y-u.y) > b.terrain.attackRange(u) + v.stats.radius) illegal++;
    if (v?.kind === "cavalry") cavalry++;
    if (losses.has(u.squad)) afterLoss++;
    tracks.find(t => t.u === u)?.shots.push(e.tick);
  });
  while (b.acceptsCommands && b.tick < 2400) {
    b.step();
    for (const t of tracks) {
      const {u, path} = t;
      if (u.hp <= 0 || u.attackAt >= 0 || (u.control?.untilTick ?? 0) > b.tick) {
        path.length = 0;
        continue;
      }
      if (!u.moving && b.time >= u.cooldown) t.idle++;
      path.push({ x: u.x, y: u.y });
      if (path.length <= 12) continue;
      const start = path.shift()!;
      const length = path.reduce((d, p, i) => d + Math.hypot(p.x-(path[i-1]??start).x,p.y-(path[i-1]??start).y),0);
      if (Math.hypot(u.x-start.x,u.y-start.y) < u.stats.radius && length > 3*u.stats.radius) t.loops++;
    }
  }
  assert(b.result?.reason === "elimination" && !b.fault && !b.events.diagnostics.failures);
  assert.equal(illegal, 0);
  return { win:b.result.winnerArmyId, ticks:b.tick, shots, cavalry, afterLoss,
    archers: tracks.map(t => ({id:t.u.id, loops:t.loops, idle:t.idle, shots:t.shots})) };
}
const a = replay(before), b = replay(next);
console.log(JSON.stringify({ a,b }));
assert.deepEqual(b,a);
assert.deepEqual(b.archers.map(t=>t.loops),[0,0]);

for (const team of [0,1]) {
  const battle = fixedBattle("G3",43,next);
  const squad = battle.squads.find(s=>s.kind==="archer" && s.team===team)!;
  const [left,right,front,far,fallen] = squad.members.map(id=>battle.store.require(id));
  const foe = battle.store.units.find(u=>u.kind==="archer" && u.team!==team)!;
  const sign = team ? 1 : -1;
  const reach = battle.terrain.attackRange(left)+foe.stats.radius;
  Object.assign(foe,{x:400,y:400+sign*(reach+4)});
  Object.assign(fallen,{x:400,y:400+sign*9,hp:0});
  Object.assign(front,{x:416,y:400+sign*12});
  Object.assign(far,{x:380,y:400+sign*12});
  const pair=[left,right];
  const living=[...pair,front,far];
  for (const [i,u] of pair.entries()) Object.assign(u,{x:395+i*10,y:400,cooldown:0,
    attackAt:-1,movementWait:"body",bowTrail:{quiet:0,points:[],stalled:.05}});
  const plan = (time:number, order=living) => {
    battle.index.rebuild([...living,foe]);
    return bowGaps([{squad,living:order,x:400,y:400}],new Set([squad.id]),battle.terrain,battle.index,
      time,.05,next.rules.balance.softCollision,()=>foe,id=>battle.store.get(id),()=>false);
  };
  assert.equal(plan(1).size,0);
  const first=plan(1.05);
  assert.equal(first.size,1);
  const [owner,claim]=[...first][0];
  assert.equal(owner,Math.min(left.id,right.id));
  assert.equal(claim.x,fallen.x);
  assert.equal(claim.y,fallen.y);
  assert.equal(claim.until,1.35);
  assert.deepEqual(plan(1.05,[...living].reverse()),first);
  const u=battle.store.require(owner);
  const other=pair.find(v=>v!==u)!;
  other.attackAt=2;
  u.movementWait=undefined;
  u.bowTrail!.gap=claim;
  u.y+=sign*2;
  assert.deepEqual(plan(1.1),first);
  u.bowTrail!.gap=claim;
  assert.equal(plan(1.36).size,0);
  u.bowTrail!.gap=claim;
  foe.y+=sign*10;
  assert.equal(plan(1.1).size,0);
  foe.y-=sign*10;
  u.bowTrail!.gap=claim;
  Object.assign(front,{x:claim.x,y:claim.y});
  assert.equal(plan(1.1).size,0);
}

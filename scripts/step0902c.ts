import assert from "node:assert/strict";
import { step0902SpearTrial as before, step0902BowTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-41-111111");
assert.equal(before.rules.soldierAI?.bowApproach, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, spearFacing: undefined,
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
assert.deepEqual(a.archers.map(t => t.loops), [3,2]);
assert.deepEqual(b.archers.map(t => t.loops), [0,0]);
assert.equal(b.win, a.win);
assert(b.shots >= a.shots && b.cavalry > 0 && b.afterLoss > 0);
assert.equal(b.ticks, a.ticks);
for (const [i, bow] of b.archers.entries()) {
  assert.deepEqual(bow.shots, a.archers[i].shots);
  assert(bow.idle <= a.archers[i].idle);
}

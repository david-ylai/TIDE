import assert from "node:assert/strict";
import type { Soldier } from "../src/battle-core/domain";
import { closingRange, closingStrike } from "../src/battle-core/soldier-ai/closing-strike";
import { step0902ApproachTrial as before, step0902StrikeTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-33-111111");
assert.equal(before.rules.soldierAI?.closingStrike, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, stableApproach: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const g10 = fixedBattle("G10", 43, next);
const rider = g10.store.units[319];
const foe = g10.store.units.find(v => v.team !== rider.team && v.kind === "archer")!;
const r = rider.stats.radius;
const group = Array.from({ length: 10 }, (_, id) => ({ ...foe, id }));
const busy = () => 1;
assert.equal(closingRange(group, () => 0), 5);
assert.equal(closingRange(group, id => Number(id < 3)), 10);
assert.equal(closingRange(group.slice(0, 3), busy), 0);
assert.equal(closingRange([...group, foe], busy), 0);
for (const kind of ["spearman", "cavalry"] as const)
  assert.equal(closingRange(group.map(v => ({ ...v, kind })), busy), 0);
const foot = group.map(v => ({ ...v, kind: "infantry" as const }));
assert.equal(closingRange(foot, id => Number(id < 3)), 0);
assert.equal(closingRange(foot, id => Number(id < 4)), 10);

for (const side of [-1, 1]) {
  const u = { ...rider, x: 0, y: 0, heading: 0, chargeSpent: true, chargeArmed: true, target: -1, attackAt: -1 };
  const a = { ...foe, id: 1, x: side * r, y: -7 * r };
  const b = { ...a, id: 2, y: -8 * r };
  const choose = (unit: Soldier, foes: Soldier[], clear = true) =>
    closingStrike(unit, foes, 10, next.rules.charge.maxTurn, id => id === a.id ? 3 : 0,
      v => v.id !== 3, v => ({ x: v.x, y: v.y + 3 * r }), p => clear && Math.abs(p.x) !== r);
  const plan = choose(u, [a, b]);
  assert.equal(plan?.foe.id, b.id);
  assert(plan && Math.abs(Math.hypot(plan.point.x - b.x, plan.point.y - b.y) - 3 * r) < 1e-8);
  assert.equal(Math.sign(plan.point.x - b.x), -side);
  assert.equal(choose(u, [b, a])?.foe.id, b.id);
  assert(!choose(u, [b], false));
  assert(!choose(u, [{ ...a, id: 3 }, { ...a, hp: 0 }, { ...a, team: u.team },
    { ...b, y: 7 * r }, { ...a, y: -11 * r }]));
  for (const change of [{ chargeSpent: false }, { chargeArmed: false }, { attackAt: 1 }, { kind: "infantry" as const }])
    assert(!choose({ ...u, ...change }, [a]));
  assert.equal(u.target, -1);
}

// Measure positive damage to another squad, not just the movement lock.
function replay(b: typeof g10, wipe: number, ids: number[]) {
  const hits = new Map<number, number>();
  b.events.subscribe(e => {
    if (e.type !== "damage" || e.amount <= 0 || e.tick <= wipe || e.tick > wipe + 80 ||
        e.sourceId === null || e.targetId === null || !ids.includes(e.sourceId)) return;
    const v = b.store.units[e.targetId];
    if (v.team !== b.store.units[e.sourceId].team && v.squad >= 0 && v.squad !== 9 && !hits.has(e.sourceId))
      hits.set(e.sourceId, e.tick);
  });
  while (b.acceptsCommands && b.tick < 2400) b.step();
  assert(b.result && !b.fault && !b.events.diagnostics.failures);
  return ids.map(id => hits.get(id) ?? Infinity);
}
const [first, second] = replay(g10, 82, [310, 319]);
const [third] = replay(fixedBattle("G5", 43, next), 104, [254]);
assert(first <= 142 && second <= 162 && third <= 184);
console.log("V33 guards, mirrored contact points and cross-squad hits passed", first, second, third);

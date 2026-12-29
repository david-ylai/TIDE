import assert from "node:assert/strict";
import { canSkipRearPoint } from "../src/battle-core/soldier-ai/mounted-reentry";
import { rollingTurn } from "../src/battle-core/soldier-ai/rolling-turn";
import { step0902RunupTrial as before, step0902ApproachTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-32-111111");
assert.equal(before.rules.soldierAI?.stableApproach, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, continuousRunup: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const b = fixedBattle("G10", 43, next);
const rider = b.store.units[310];
const r = rider.stats.radius;
const foe = b.store.units.find(v => v.team !== rider.team && v.hp > 0)!;
const limit = next.rules.balance.facingTurnRate / next.rules.balance.hz;
const rad = Math.PI / 180;
for (const side of [-1, 1]) {
  const bearing = side * Math.PI / 2;
  const u = { ...rider, x: 0, y: 0, moving: true, chargeSpent: true, chargeArmed: false,
    chargeDistance: 0, mountedTurn: { squad: 7, bearing } };
  const v = { ...foe, x: side * 20 * r, y: 0 };
  const rear = { x: -side * .8 * r, y: 0 };
  const ahead = { x: side * r, y: 0 };
  assert(canSkipRearPoint(u, 7, v, rear, ahead));
  assert(!canSkipRearPoint(u, 8, v, rear, ahead));
  assert(!canSkipRearPoint(u, 7, { ...v, hp: 0 }, rear, ahead));
  assert(!canSkipRearPoint(u, 7, { ...v, team: u.team }, rear, ahead));
  assert(!canSkipRearPoint(u, 7, { ...v, x: side * 10 * r }, rear, ahead));
  assert(!canSkipRearPoint(u, 7, v, ahead, rear));
  assert(!canSkipRearPoint(u, 7, v, rear, { x: -side * 2 * r, y: 0 }));
  assert(!canSkipRearPoint(u, 7, v, { x: -side * 2 * r, y: 0 }, ahead));
  for (const change of [{ moving: false }, { chargeSpent: false }, { chargeArmed: true },
    { chargeDistance: 2 * r }, { mountedTurn: undefined }, { kind: "infantry" as const }])
    assert(!canSkipRearPoint({ ...u, ...change }, 7, v, rear, ahead));

  const turn = (rearWing: boolean, braking: boolean) =>
    rollingTurn({ squad: 7, bearing, rearWing }, -side * 120 * rad, -side * 45 * rad, 4, limit, braking);
  assert(turn(false, true).step > 0);
  assert(turn(true, false).step > 0);
  assert.equal(turn(true, true).step, 0);
}

// Compare actual enemy damage, not just a new lock. G10's first opponent
// for this formation is squad 9, eliminated at tick 82.
let hit: number | undefined;
b.events.subscribe(e => {
  if (e.type !== "damage" || e.tick <= 82 || e.amount <= 0 || e.sourceId !== rider.id ||
      e.targetId === null) return;
  const target = b.store.units[e.targetId];
  if (target.team !== rider.team && target.squad >= 0 && target.squad !== 9) hit ??= e.tick;
});
while (b.acceptsCommands && b.tick < 2400) b.step();
assert(b.result && !b.fault && !b.events.diagnostics.failures);
assert(hit !== undefined && hit < 156);
console.log("V32 profile, mirrored turns, approach guards and G10 repeat hit passed", hit);

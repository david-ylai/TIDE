import assert from "node:assert/strict";
import { forwardTravel } from "../src/battle-core/soldier-ai/charge-waves";
import { rollingTurn } from "../src/battle-core/soldier-ai/rolling-turn";
import { step0902TurnTrial as before, step0902RunupTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-31-111111");
assert.equal(before.rules.soldierAI?.continuousRunup, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, rollingTurn: undefined,
} } }));
const { rules } = next;
const dt = 1 / rules.balance.hz;
assert.equal(rules.balance.chargeRunup, 58);
assert.equal(rules.balance.facingTurnRate, before.rules.balance.facingTurnRate);
assert.deepEqual(rules.charge, before.rules.charge);
assert.deepEqual(rules.cavalryTrial, before.rules.cavalryTrial);

const angle = rules.balance.facingTurnRate * dt;
for (const sign of [-1, 1]) {
  const plan = (bearing: number, braking: boolean) =>
    rollingTurn({ squad: 1, bearing }, 0, sign * Math.PI / 2, 4.6, angle, braking);
  assert(plan(Math.PI, false).step > 0);
  assert.equal(plan(Math.PI, true).step, 0);
  assert(plan(0, true).step > 0);
}

const b = fixedBattle("G9", 43, next);
const rider = b.store.units[115];
const ahead = { x: 0, y: -50 };
const side = { x: 50, y: 0 };
const u = { ...rider, prevX: 0, prevY: 0, x: 0, y: -3, moving: true,
  intendedTravel: { x: 0, y: -3 }, chargeSpent: true, chargeRound: 1, chargeDistance: 55,
  chargeGoal: { ...side, approach: ahead } };
assert.equal(forwardTravel(u, 3, before.rules, dt), 0);
assert.equal(forwardTravel(u, 3, rules, dt), 3);
assert.equal(forwardTravel({ ...u, chargeGoal: side }, 3, rules, dt), 0);
assert.equal(forwardTravel({ ...u, chargeGoal: { ...ahead, approach: ahead } }, 3, rules, dt), 3);
assert.equal(forwardTravel({ ...u, chargeGoal: { ...side, approach: { x: 0, y: 50 } } }, 3, rules, dt), 0);
assert.equal(forwardTravel({ ...u, y: -10 }, 10, rules, dt), 3);
assert.equal(forwardTravel({ ...u, y: 2 }, 2, rules, dt), 0);
assert.equal(forwardTravel({ ...u, moving: false }, 3, rules, dt), 0);
assert.equal(forwardTravel({ ...u, coastingStep: true }, 3, rules, dt), 0);
assert.equal(forwardTravel({ ...u, attackAt: 0 }, 3, rules, dt), 0);

// Measure real impacts, not just the ready flag. A second body belongs to
// the same round. The diagnostic event bus catches callback errors.
const rounds = new Map<string, number[]>();
b.events.subscribe(e => {
  if (e.type !== "chargeImpact" || e.sourceId === null || e.targetId === null) return;
  const key = e.sourceId + "/" + b.store.units[e.sourceId].chargeRound;
  if (!rounds.has(key)) rounds.set(key, []);
  rounds.get(key)!.push(e.targetId);
});
while (b.acceptsCommands && b.tick < 2400) {
  b.step();
  if (b.tick === 98) assert(rider.chargeDistance > 55 && !rider.chargeArmed);
  // The formation switches at 99, before the local enemy is close enough.
  if (b.tick === 99 || b.tick === 100) {
    assert(!rider.chargeGoal?.approach && !rider.chargeArmed);
    assert(rider.chargeDistance > 55 && rider.chargeStoppedSeconds! > 0);
  }
  if (b.tick === 101) {
    assert(rider.chargeGoal?.approach && !rider.chargeArmed);
    assert.equal(rider.chargeStoppedSeconds, 0);
  }
  if (b.tick === 103) {
    assert(rider.chargeGoal?.approach);
    assert.equal(rider.chargeDistance, 58);
    assert(rider.chargeArmed);
  }
}
assert(b.result && !b.fault && !b.events.diagnostics.failures);
assert.deepEqual(rounds.get("115/2"), [13, 15]);
for (const targets of rounds.values()) {
  assert(targets.length <= 2);
  assert.equal(new Set(targets).size, targets.length);
}
console.log("V31 run-up projections, braking, profile isolation and G9 repeat impacts passed");

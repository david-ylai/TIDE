import assert from "node:assert/strict";
import type { Soldier } from "../src/battle-core/domain";
import { transitBearing } from "../src/battle-core/soldier-ai/forward-transit";
import { step0902StrikeTrial as before, step0902TransitTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-34-111111");
assert.equal(before.rules.soldierAI?.forwardTransit, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, closingStrike: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const battle = fixedBattle("G9", 43, next, true);
const rider = battle.store.units[115];
const r = rider.stats.radius;
const u: Soldier = { ...rider, x: 0, y: 0, attackAt: -1, chargeSpent: true, chargeArmed: false };
const forward = { x: 0, y: -30 * r };
const order = { squad: 3, bearing: 0, orderTicks: 6 };
const rear = Math.PI, bend = 2 * Math.PI / 3;
const yes = () => true, no = () => false;
const aim = (slot = rear, ticks = 6, distance = r) =>
  transitBearing(u, { ...order, orderTicks: ticks }, forward, slot, distance, no, yes);
assert.equal(aim(rear, 2), 0);
assert.equal(aim(bend, 6), 0);
assert.equal(aim(rear, 1), undefined);
assert.equal(aim(bend, 5), undefined);
assert.equal(aim(0), undefined);
assert.equal(aim(rear, 6, 9 * r), undefined);
assert.equal(transitBearing(u, order, forward, bend, r, yes, yes), undefined);
assert.equal(transitBearing(u, order, forward, rear, r, no, no), undefined);
for (const state of [{ kind: "infantry" as const }, { chargeSpent: false }, { attackAt: 1 }, { chargeArmed: true }])
  assert.equal(transitBearing({ ...u, ...state }, order, forward, rear, r, no, yes), undefined);

for (const side of [-1, 1]) {
  const test = { ...u, heading: side * .3 };
  const heading = transitBearing(test, order, forward, rear, r, no, p => Math.abs(p.x) > .01);
  assert(heading !== undefined && Math.abs(heading - side * .52) < 1e-8);
}
const armed = { ...u, chargeArmed: true };
const continuing = { ...order, continuing: true };
const mid = { x: 0, y: -20 * r };
assert.equal(transitBearing(u, order, mid, rear, r, no, yes), undefined);
assert.equal(transitBearing(armed, continuing, mid, rear, r, no, yes), 0);
assert.equal(transitBearing(armed, continuing, { x: 0, y: -15 * r }, rear, r, no, yes), undefined);

// Check the full simulation handoff, including resets when the order changes.
let corrected = 0, carried = 0;
let prior: Soldier["mountedTurn"];
while (battle.acceptsCommands && battle.tick < 2400) {
  battle.step();
  const turn = rider.mountedTurn;
  if (turn?.corrected) {
    assert(turn.returning && (turn.orderTicks ?? 0) >= 2);
    corrected++;
  }
  if (turn?.continuing) {
    assert(prior?.corrected && turn.squad === prior.squad);
    if (rider.chargeArmed) carried++;
  }
  if (turn && turn.squad !== prior?.squad) assert.equal(turn.orderTicks, 1);
  prior = turn;
}
assert(battle.result && !battle.fault && !battle.events.diagnostics.failures);
assert(corrected > 0 && carried > 0);
console.log("V34 transit guards, mirrored probes and G9 charge handoff passed", corrected, carried);

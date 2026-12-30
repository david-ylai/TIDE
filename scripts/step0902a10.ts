import assert from "node:assert/strict";
import { approachHandoff, resumeRun } from "../src/battle-core/soldier-ai/mounted-handoff";
import { step0902RoutesTrial as before, step0902HandoffTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-38-111111");
assert.equal(before.rules.soldierAI?.mountedHandoff, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, mountedRoutes: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const battle = fixedBattle("G5", 43, next);
const rider = battle.store.units[258];
assert.equal(rider.kind, "cavalry");
const u = { ...rider, x: 0, y: 0, heading: 0, target: -1, attackAt: -1, chargeArmed: false };
const r = u.stats.radius;
const foe = { ...u, team: u.team === 0 ? 1 as const : 0 as const, id: 70, squad: 5, hp: 10, y: -12 * r };
const prior = { squad: 8, bearing: 0, approach: { id: foe.id, aim: 0, left: 0 } };
const slot = { x: 0, y: r };
const yes = () => true;
const turn = () => ({ squad: 8, bearing: 0 });
const changed = { squad: 9, bearing: 0 };
const first = turn();
assert(approachHandoff(u, first, prior, slot, foe, false, yes)!.y < 0);
assert(approachHandoff(u, turn(), first, slot, { ...foe, x: 10 * r }, false, yes)!.x > 0);
assert.equal(approachHandoff(u, changed, prior, slot, foe, false, yes), undefined);
for (const other of [{ ...foe, squad: 8 }, { ...foe, hp: 0 }, { ...foe, team: u.team }, { ...foe, id: 71 }, { ...foe, y: -r }])
  assert.equal(approachHandoff(u, turn(), prior, slot, other, false, yes), undefined);
assert.equal(approachHandoff(u, turn(), prior, slot, foe, false, () => false), undefined);
const empty = { ...turn(), vacantSlot: true, recovery: { x: 0, y: -10, count: 3, idle: 2, remaining: 0 } };
assert(approachHandoff(u, empty, empty, slot, undefined, true, yes)!.y < 0);
assert.equal(approachHandoff(u, empty, empty, slot, undefined, false, yes), undefined);
const brief = { ...empty, recovery: { ...empty.recovery, idle: 1 } };
assert.equal(approachHandoff(u, brief, empty, slot, undefined, true, yes), undefined);
assert(approachHandoff({ ...u, chargeDistance: r }, brief, empty, slot, undefined, true, yes)!.y < 0);
const run = { ...u, chargeGoal: { x: 0, y: -40 * r } };
assert.equal(resumeRun(run, 0, Math.PI, yes), 0);
assert.equal(resumeRun(run, 0, 0, yes), undefined);
assert.equal(resumeRun(run, 0, Math.PI, () => false), undefined);
for (const protectedUnit of [{ ...run, target: 1 }, { ...run, chargeArmed: true }, { ...run, attackAt: 5 }]) {
  assert.equal(resumeRun(protectedUnit, 0, Math.PI, yes), undefined);
  assert.equal(approachHandoff(protectedUnit, turn(), prior, slot, foe, false, yes), undefined);
}
console.log("A.10 handoff, moving target, charge and blocking guards passed");

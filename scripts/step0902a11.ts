import assert from "node:assert/strict";
import { focusStep } from "../src/battle-core/soldier-ai/mounted-focus";
import { step0902HandoffTrial as before, step0902FocusTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-39-111111");
assert.equal(before.rules.soldierAI?.mountedFocus, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, mountedHandoff: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const battle = fixedBattle("G5", 43, next);
const rider = battle.store.units[258];
assert.equal(rider.kind, "cavalry");
const u = { ...rider, chargeDistance: rider.stats.radius, x: 0, y: 0, heading: 0, target: -1, attackAt: -1, chargeArmed: false };
const r = u.stats.radius;
const foe = { ...u, team: u.team === 0 ? 1 as const : 0 as const, id: 70, squad: 5, hp: 10, y: -15 * r };
const turn = () => ({ squad: 5, bearing: 0 });
const first = turn(), slot = { x: 0, y: r }, yes = () => true, nearby = () => undefined;
assert.equal(focusStep(u, first, turn(), slot, foe, nearby, yes), undefined);
const away = { ...foe, y: -16 * r };
const corrected = turn();
assert(focusStep(u, corrected, first, slot, away, nearby, yes)!.y < 0);
assert(focusStep(u, turn(), corrected, slot, away, nearby, yes)!.y < 0);
assert.equal(focusStep({ ...u, chargeDistance: 3 * r }, turn(), first, slot, away, nearby, yes), undefined);
assert.equal(focusStep(u, turn(), first, slot, away, nearby, () => false), undefined);
assert.equal(focusStep(u, turn(), first, slot, foe, nearby, yes), undefined);
assert.equal(focusStep(u, turn(), first, slot, { ...away, id: 71 }, nearby, yes), undefined);
assert.equal(focusStep(u, turn(), { ...first, squad: 4 }, slot, away, nearby, yes), undefined);
const vacant = { ...turn(), vacantSlot: true, recovery: { x: 0, y: -5, count: 3, idle: 2, remaining: 0 } };
const far = { x: 0, y: 12 * r }, close = () => ({ ...foe, y: -3 * r });
assert(focusStep(u, vacant, turn(), far, undefined, close, yes)!.y < 0);
assert.equal(focusStep(u, vacant, turn(), far, undefined, () => foe, yes), undefined);
for (const guarded of [{ ...u, target: 1 }, { ...u, attackAt: 1 }, { ...u, chargeArmed: true }])
  assert.equal(focusStep(guarded, vacant, turn(), far, undefined, close, yes), undefined);
console.log("A.11 focus, approach continuity and necessary reversals passed");

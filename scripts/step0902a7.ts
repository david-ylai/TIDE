import assert from "node:assert/strict";
import type { Soldier } from "../src/battle-core/domain";
import { recoveryStep, slotBearing } from "../src/battle-core/soldier-ai/pursuit-recovery";
import { DynamicTargeting } from "../src/battle-core/soldier-ai/dynamic-targeting";
import { step0902TransitTrial as before, step0902RecoveryTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-35-111111");
assert.equal(before.rules.soldierAI?.pursuitRecovery, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, forwardTransit: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const battle = fixedBattle("G9", 43, next, true);
const { store, terrain, index } = battle;
const rider = store.units[115];
assert.equal(rider.kind, "cavalry");
const r = rider.stats.radius;
const unit: Soldier = { ...rider, x: 0, y: 0, heading: 0 };
const prior = { x: 0, y: -30*r, count: 10, idle: 4, remaining: 0 };
const current = { ...prior, idle: 5, x: r/2 };
const yes = () => true, no = () => false;
assert.equal(recoveryStep(unit, prior, { ...prior }, no, yes), undefined);
assert.equal(recoveryStep(unit, prior, current, yes, yes), undefined);
assert.equal(recoveryStep(unit, prior, current, no, no), undefined);
assert.equal(recoveryStep(unit, prior, { ...current, y: -20*r }, no, yes), undefined);
assert.equal(current.remaining, 0);
const lead = recoveryStep(unit, prior, current, no, yes);
assert(lead && lead.y < 0 && Math.abs(lead.x / -lead.y - 2/30) < 1e-8);
assert.equal(current.remaining, 8);
const casualty = recoveryStep(unit, prior, { ...current, count: 9 }, no, yes);
assert(casualty && Math.abs(casualty.x / -casualty.y - .5/30) < 1e-8);
const active = { ...prior, idle: 0 };
const flank = recoveryStep(unit, current, active, no, p => p.x > 0);
assert(flank && flank.x > 0 && active.remaining === 7);
assert.equal(recoveryStep(unit, { ...current, remaining: 1 }, { ...prior, idle: 0 }, no, yes), undefined);

assert.equal(recoveryStep(unit, prior, { ...current, count: 3, y: -24*r }, no, yes), undefined);
const goal = { x: 0, y: -30*r };
const aim = (angle: number, y: number, clear: () => boolean) =>
  slotBearing(unit, 0, angle, { ...goal, y }, next.rules.balance.localEngage, radius => radius > 10*r, clear);
assert.equal(aim(Math.PI, goal.y, yes), 0);
assert.equal(aim(Math.PI, goal.y, no), Math.PI);
assert.equal(aim(Math.PI, -20*r, yes), Math.PI);
assert.equal(aim(Math.PI, -100*r, yes), Math.PI);
assert.equal(aim(.5, goal.y, yes), .5);

const stale: Soldier = { ...unit, mountedTurn: { squad: 2, bearing: 0, orderTicks: 6 } };
const far = { x: 0, y: -100*r };
assert.equal(slotBearing(stale, 0, Math.PI, far, 115, yes, yes), Math.PI);
stale.mountedTurn!.previousSlotAdjustment = true;
assert.equal(slotBearing(stale, 0, Math.PI, far, 115, yes, yes), 0);
assert.equal(slotBearing({ ...unit, chargeDistance: r }, 0, Math.PI, goal, 115, yes, yes), Math.PI);

// Reproduce a lost melee windup with a replacement already in reach.
const [dead, alternative, distant] = store.units.filter(v => v.team !== rider.team && !v.hero);
Object.assign(rider, { x: 450, y: 500, heading: 0, chargeSpent: true, chargeArmed: false,
  target: dead.id, attackTarget: dead.id, attackAt: 1, cooldown: 2 });
Object.assign(dead, { hp: 0 });
Object.assign(alternative, { x: 450, y: 485 });
Object.assign(distant, { x: 450, y: 200 });
index.rebuild([rider, alternative, distant]);
index.prepareTargetClaims([rider]);
const ai = new DynamicTargeting(next.rules);
assert(ai.canRecover(rider, terrain));
assert(!new DynamicTargeting(before.rules).canRecover(rider, terrain));
assert(!ai.canRecover({ ...rider, chargeArmed: true }, terrain));
assert(!ai.canRecover({ ...rider, kind: "spearman" }, terrain));
const hp = alternative.hp;
battle.combat.tick(.95, 19);
assert.equal(rider.target, dead.id);
assert.equal(rider.attackAt, 1);
battle.combat.tick(1, 20);
assert.equal(rider.attackAt, -1);
assert.equal(rider.target, alternative.id);
assert.equal(index.targetClaims(alternative.id), 1);
assert.equal(index.targetClaims(dead.id), 0);
assert.equal(rider.attackTarget, dead.id);
assert.equal(rider.cooldown, 2);
assert.equal(alternative.hp, hp);
alternative.hp = 0;
rider.attackTarget = alternative.id;
rider.attackAt = 1.05;
battle.combat.tick(1.05, 21);
assert.equal(rider.target, -1);
console.log("A.7 pursuit and cancelled melee checks passed");

import assert from "node:assert/strict";
import { createSpatialIndex } from "../src/battle-core/spatial-index";
import type { Soldier } from "../src/battle-core/domain";
import { adjacentArcher, continueMarch, earlierStrike } from "../src/battle-core/soldier-ai/mounted-continuity";
import type { LineOrder } from "../src/battle-core/contact-line";
import { step0902RecoveryTrial as before, step0902ContinuityTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-36-111111");
assert.equal(before.rules.soldierAI?.mountedContinuity, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, pursuitRecovery: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const battle = fixedBattle("G5", 43, next);
const { terrain, store } = battle;
const { SpatialIndex } = createSpatialIndex(next.rules);
const index = new SpatialIndex();
const rider = store.units[258], old = store.units[92], fresh = store.units[93], infantry = store.units[239];
assert.equal(rider.kind, "cavalry");
assert.equal(old.kind, "archer");
assert.equal(infantry.kind, "infantry");
const r = rider.stats.radius, reach = terrain.attackRange(rider);
const u: Soldier = { ...rider, x: 460, y: 550, heading: 0, chargeGoal: { x: 460, y: 340 },
  chargeSpent: true, chargeArmed: false, cooldown: 0, attackAt: -1, target: -1,
  mountedTurn: { bearing: 0, orderTicks: 6, squad: old.squad, recovery: { x: 460, y: 340, count: 8, idle: 1, remaining: 0 } } };
const slot: LineOrder = { point: u, lineSquad: u.squad, role: "reserve", stage: "engage", row: 1 };
const yes = () => true, no = () => false;
assert.equal(continueMarch(u, slot, false, no, yes, 8), undefined);
assert.equal(continueMarch(u, slot, true, yes, yes, 8), undefined);
assert.equal(continueMarch(u, slot, true, no, no, 8), undefined);
assert.equal(continueMarch(u, { ...slot, reservation: u }, true, no, yes, 8), undefined);
assert.equal(continueMarch(u, { ...slot, role: "screenedReserve" }, true, no, yes, 8), undefined);
assert.equal(continueMarch(u, { ...slot, approachTarget: old.id }, true, no, yes, 8), undefined);
assert.equal(continueMarch(u, slot, true, no, yes, 3), undefined);
assert.equal(continueMarch({ ...u, mountedTurn: { ...u.mountedTurn!, orderTicks: 5 } }, slot, true, no, yes, 11), undefined);
const stalled: Soldier = { ...u, mountedTurn: { ...u.mountedTurn!, orderTicks: 5,
  recovery: { ...u.mountedTurn!.recovery!, idle: 4 } } };
assert(continueMarch(stalled, slot, true, no, yes, 11));
const open = continueMarch(u, slot, true, no, yes, 8);
assert(open && open.y < u.y && open.x === u.x);
const side = continueMarch(u, slot, true, no, p => p.x < u.x, 8);
assert(side && side.x < u.x && side.y < u.y);
assert.equal(continueMarch({ ...u, mountedTurn: undefined }, slot, true, no, yes, 8), undefined);
assert(continueMarch({ ...u, chargeArmed: true, mountedTurn: undefined }, slot, true, no, yes, 8));

const t = 2, dt = 1 / battle.hz;
const victim = { ...old, hp: 6, x: u.x, y: u.y - reach };
const ally = { ...infantry, x: u.x + 14, y: victim.y, attackAt: t + dt, attackTarget: victim.id };
const alternative = { ...fresh, x: u.x, y: u.y - reach - fresh.stats.radius - r / 2 };
index.rebuild([u, victim, ally, alternative]);
index.prepareTargetClaims([u, victim, ally, alternative]);
assert(earlierStrike(u, ally, victim, t, dt, terrain));
assert(!earlierStrike(u, { ...ally, attackAt: t + u.stats.windup - .001 }, victim, t, dt, terrain));
assert(!earlierStrike(u, { ...ally, attackTarget: alternative.id }, victim, t, dt, terrain));
assert(!earlierStrike(u, { ...ally, hp: 0 }, victim, t, dt, terrain));
assert(!earlierStrike(u, { ...ally, x: 0 }, victim, t, dt, terrain));
assert(!earlierStrike(u, { ...ally, attackAt: t + u.stats.windup }, victim, t, dt, terrain));
const pick = (unit: Soldier, blocked = false, lethal?: Set<number>) =>
  adjacentArcher(unit, victim, t, dt, reach, terrain, index, lethal, foe => foe, () => !blocked);
assert.equal(pick(u)?.foe.id, alternative.id);
assert.equal(pick(u, true), undefined);
assert.equal(pick(u, false, new Set([alternative.id])), undefined);
assert.equal(pick({ ...u, chargeArmed: true }), undefined);
assert.equal(pick({ ...u, cooldown: t + dt }), undefined);
index.changeTarget(ally, alternative.id);
assert.equal(pick(u), undefined);
assert.equal(victim.hp, 6);
assert.equal(u.cooldown, 0);
assert.equal(u.attackAt, -1);
console.log("A.8 march, protected contact lanes, attack timing and target claims passed");

import assert from "node:assert/strict";
import { mountedCourse, continueApproach } from "../src/battle-core/soldier-ai/mounted-reentry";
import { step0811CourseTrial as before, step0902ReentryTrial as next } from "../src/idlearmy/data/v43-tactics";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-29-111111");
assert.equal(sandboxConfiguration(next.version, next.rulesVersion).configuration, next);
assert.equal(sandboxConfiguration(before.version, before.rulesVersion).configuration, before);
assert.equal(before.rules.soldierAI?.mountedReentry, undefined);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, steadyCourse: undefined,
} } }));

const fixture = fixedBattle("K4", 0, next);
const rider = fixture.store.units.find(u => u.kind === "cavalry")!;
const foe = fixture.store.units.find(u => u.team !== rider.team)!;
const direction = { x: 1, y: 0 };
Object.assign(rider, { x: 300, y: 400, intendedTravel: direction, chargeSpent: true });
Object.assign(foe, { x: 350, y: 400 });
const course = mountedCourse(rider, 0, undefined, 1, .3);
assert(course);
rider.intendedTravel = undefined;
assert.equal(mountedCourse(rider, 0, course, 1.1, .3), course);
assert.equal(mountedCourse(rider, 0, course, 1.3, .3), undefined);
assert.equal(mountedCourse(rider, 1, course, 1.1, .3), undefined);
rider.intendedTravel = direction;
assert.equal(mountedCourse(rider, undefined, course, 1.1, .3), undefined);
for (const change of [
  { chargeSpent: false }, { chargeArmed: true }, { kind: "archer" as const },
  { followThrough: { first: 1, heading: 0, until: 3, remaining: 1 } },
  { coast: { heading: 0, remaining: 1, total: 1 } },
]) assert.equal(mountedCourse({ ...rider, ...change }, 0, course, 1.1, .3), undefined);

const angles = [0, Math.PI / 6, -Math.PI / 6, Math.PI];
const alternative = continueApproach(rider, foe, direction, angles, p => p.y > rider.y);
assert(alternative && alternative.x > rider.x && alternative.y > rider.y);
assert(Math.hypot(foe.x-alternative.x, foe.y-alternative.y) < foe.x-rider.x);
assert.equal(continueApproach(rider, foe, direction, angles, () => false), undefined);
assert.equal(continueApproach(rider, foe, { x: -1, y: 0 }, angles, () => true), undefined);
assert.equal(continueApproach(rider, { ...foe, hp: 0 }, direction, angles, () => true), undefined);

// Compare all units through the first enemy wipe. An earlier change to the
// wedge, charge or allied movement would change this snapshot.
const old = fixedBattle("G7", 43, before);
const battle = fixedBattle("G7", 43, next);
const snapshot = (b: typeof battle) => b.store.units.map(u =>
  [u.hp, u.x, u.y, u.target, u.heading, u.chargeRound, u.chargeArmed, u.chargeSpent]);
const hits: { tick: number; squad: number }[] = [];
battle.events.subscribe(e => {
  if (e.type === "damage" && e.amount > 0 && e.sourceId === 271 && e.targetId !== null)
    hits.push({ tick: e.tick, squad: battle.store.units[e.targetId].squad });
});
while (battle.tick < 70) {
  old.step();
  battle.step();
  assert.deepEqual(snapshot(battle), snapshot(old));
}
while (battle.acceptsCommands && battle.tick < 156) battle.step();
assert(!battle.fault && !battle.events.diagnostics.failures);
assert(hits.some(h => h.squad === 9 && h.tick <= 76));
assert(hits.some(h => h.squad !== 9 && h.tick > 76));
console.log("V29 configuration, direction, blocking, charge exclusions, opening and G7 re-engagement passed");

import assert from "node:assert/strict";
import { openRoute } from "../src/battle-core/soldier-ai/mounted-routes";
import { step0902ContinuityTrial as before, step0902RoutesTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-37-111111");
assert.equal(before.rules.soldierAI?.mountedRoutes, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, mountedContinuity: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

const battle = fixedBattle("G5", 43, next);
const rider = battle.store.units[258];
assert.equal(rider.kind, "cavalry");
const u = { ...rider, x: 0, y: 0, heading: 0 };
const r = u.stats.radius, origin = { x: 0, y: 0 };
const start = { x: 0, y: r };
const trail = [start, { x: 2 * r, y: r }, { x: r, y: 0 }, origin];
const yes = () => true;
assert.equal(openRoute(u, [start, origin], Math.PI, r, 0, yes), undefined);
assert.equal(openRoute(u, trail, 0, r, 0, yes), undefined);
assert.equal(openRoute(u, trail, Math.PI, r, 0, yes), 0);
assert.equal(openRoute(u, trail, Math.PI, r, -Math.PI / 2, yes), -Math.PI / 2);
assert.equal(openRoute(u, trail, Math.PI, r, 0, () => false), undefined);
for (const sign of [-1, 1]) {
  const flank = openRoute(u, trail, Math.PI, r, 0, p => sign * p.x > 0);
  assert(flank !== undefined && sign * flank > 0 && Math.cos(flank) > 0);
}
console.log("A.9 mounted routes OK");

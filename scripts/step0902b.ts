import assert from "node:assert/strict";
import { step0902FocusTrial as before, step0902SpearTrial as next } from "../src/idlearmy/data/v43-tactics";
import { sandboxConfiguration } from "../src/idlearmy/data/sandbox-configurations";
import { validateConfiguration } from "../src/idlearmy/battle/validation";
import { fixedBattle } from "./step08-scenes";

assert.equal(next.version, "v43-soldiers-40-111111");
assert.equal(before.rules.soldierAI?.spearFacing, undefined);
for (const config of [before, next])
  assert.equal(sandboxConfiguration(config.version, config.rulesVersion).configuration, config);
assert.throws(() => validateConfiguration({ ...next, rules: { ...next.rules, soldierAI: {
  ...next.rules.soldierAI!, mountedFocus: undefined,
} } }));
assert.deepEqual(next.rules.charge, before.rules.charge);
assert.deepEqual(next.rules.cavalryTrial, before.rules.cavalryTrial);
assert.deepEqual(next.rules.balance, before.rules.balance);

function compare(name: string, reversed: boolean) {
  const battles = [before, next].map(c => fixedBattle(name, 43, c, reversed));
  const [a, b] = battles;
  const hits = new Map<number,number>();
  let checkedHits = 0;
  b.events.subscribe(e => {
    if (e.type !== "damage" || e.observation?.source.kind !== "spearman") return;
    const { source, target } = e.observation;
    if (source.x !== target.x || source.y !== target.y)
      hits.set(source.id, Math.atan2(target.x - source.x, source.y - target.y));
  });
  const logs = battles.map(game => {
    const events: unknown[] = [];
    game.events.subscribe(e => events.push([e.tick, e.type, e.sourceId, e.targetId, e.amount]));
    return events;
  });
  const counts = battles.map(() => ({ march: 0, backward: 0, offAxis: 0, thrust: 0, missedAim: 0, brace: 0 }));
  while (a.acceptsCommands && a.tick < 2400) {
    hits.clear();
    assert(b.acceptsCommands);
    for (const [i, game] of battles.entries()) {
      game.step();
      const c = counts[i];
      for (const u of game.store.units) {
        if (u.kind !== "spearman" || u.hp <= 0 || (u.control?.untilTick ?? 0) > game.tick) continue;
        const h = game.view.store.units[u.id].heading;
        assert(Number.isFinite(h));
        if (u.preparingPike) {
          c.brace++;
          assert.equal(h, u.heading);
        } else if (i === 1 && hits.has(u.id) && !u.moving) {
          assert(Math.cos(h - hits.get(u.id)!) > .999999);
          checkedHits++;
        } else if (u.attackAt >= 0) {
          const t = game.store.get(u.attackTarget);
          if (!t || t.hp <= 0 || t.team === u.team || (u.x === t.x && u.y === t.y)) continue;
          c.thrust++;
          if (Math.cos(h - Math.atan2(t.x - u.x, u.y - t.y)) < .999999) c.missedAim++;
        } else if (u.moving) {
          const dx = u.x - u.prevX, dy = u.y - u.prevY;
          if (!dx && !dy) continue;
          const dot = Math.cos(h - Math.atan2(dx, -dy));
          c.march++;
          if (dot < 0) c.backward++;
          if (dot < Math.SQRT1_2 - 1e-8) c.offAxis++;
        }
      }
    }
    assert.deepEqual(a.store.units.map(u => [u.x,u.y,u.hp,u.heading,u.target,u.attackAt]),
      b.store.units.map(u => [u.x,u.y,u.hp,u.heading,u.target,u.attackAt]));
  }
  assert(a.result && b.result && !a.fault && !b.fault);
  assert.equal(a.result.winnerArmyId,b.result.winnerArmyId);
  assert.deepEqual(logs[0],logs[1]);
  console.log(JSON.stringify({ name, reversed, ticks: a.tick, checkedHits, counts }));
  assert(checkedHits > 0);
  assert.equal(counts[1].offAxis + counts[1].missedAim, 0);
}
for (const name of ["G7","G9","G10"]) compare(name, false);
compare("G10", true);

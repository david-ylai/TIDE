import assert from "node:assert/strict";
import { createCharge } from "../src/battle-core/charge";
import { createTiming } from "../src/battle-core/timing";
import { step0902SpearTrial, step0902StableTrial } from "../src/idlearmy/data/v43-tactics";
import { stressBattle } from "./soldier-stress";

const config = process.env.STABLE46==="1" ? step0902StableTrial : step0902SpearTrial;
const charge = createCharge(config.rules, createTiming(config.rules));
const battle = stressBattle(125, config);
const units = battle.store.units;
const near = (h: number, expected: number) => assert(Math.cos(h - expected) > .999999);
for (const team of [0,1]) {
  const p = units.find(u => u.team === team && u.kind === "spearman")!;
  const enemy = units.find(u => u.team !== team && u.kind === "cavalry")!;
  const view = battle.view.store.units[p.id];
  Object.assign(p, { x: 400, y: 400, moving: true, target: -1, attackAt: -1 });
  for (let i = 0; i < 16; i++) {
    const h = i * Math.PI / 8, x = 2 * Math.sin(h), y = -2 * Math.cos(h);
    Object.assign(p, { prevX: p.x - x, prevY: p.y - y, heading: h + Math.PI, intendedTravel: {x, y} });
    near(view.heading, h);
    assert.equal(p.heading, h + Math.PI);
  }
  Object.assign(p, { prevX: 398, prevY: 400, intendedTravel: {x: 2, y: 0}, target: enemy.id });
  Object.assign(enemy, {x: 415, y: 395});
  near(view.heading, Math.atan2(15, 5));
  enemy.x = 385;
  near(view.heading, Math.PI / 2);
  p.attackTarget = enemy.id;
  p.attackAt = 1;
  p.target = -1;
  near(view.heading, Math.atan2(-15,5));
  enemy.hp = 0;
  assert.equal(view.heading, p.heading);
  enemy.hp = 10;
  p.attackAt = -1;
  p.control = { untilTick: 2, immuneUntilTick: 4 };
  assert.equal(view.heading, p.heading);
  p.control = undefined;
  p.moving = false;
  p.heading = team ? Math.PI : 0;
  p.preparingPike = true;
  p.brace = { heading: p.heading, readyAt: .4 };
  enemy.x = p.x;
  enemy.y = p.y + (team ? 1 : -1) * 10;
  assert.equal(view.heading, p.heading);
  assert(!charge.isBracedAgainst(p, enemy, .2));
  assert(charge.isBracedAgainst(p, enemy, .4));
  enemy.y = 2 * p.y - enemy.y;
  assert(!charge.isBracedAgainst(p, enemy, .4));
}
console.log(config.version,"mirrored travel, approach, strike, control and brace passed");

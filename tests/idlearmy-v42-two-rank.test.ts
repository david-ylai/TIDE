import { expect, it } from "vitest";
import type { Soldier } from "../src/battle-core/domain";
import { frontageDistance as distance } from "../src/battle-core/frontage-windows";
import { angleDelta } from "../src/battle-core/movement-policy";
import { twoRankFront } from "../src/battle-core/two-rank-front";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { pressurePlaytestConfiguration, twoRankComparisonConfiguration, twoRankPlaytestConfiguration } from "../src/idlearmy/battle/runtime";
import { twoRankScenario, type TwoRankCase } from "../src/idlearmy/data/two-rank-scenarios";

const round = (value: number) => +value.toFixed(2);

function observe(key: TwoRankCase, variant: "baseline" | "equal" | "play", narrow?: "narrow") {
  const session = new ScenarioBattle(twoRankScenario(key, variant, narrow)), b = session.battle;
  const { units } = b.store;
  const blue = units.filter(u => u.team === 0), red = units.filter(u => u.team === 1);
  const left = Math.min(...blue.map(u => u.x)), right = Math.max(...blue.map(u => u.x));
  const last = units.map(u => ({ x: u.x, y: u.y, heading: u.heading, turn: 0, dx: 0, dy: 0 }));
  const wingWalkers = new Set<number>(), realShoulder = new Set<number>(), wingHits = new Set<number>();
  const commandedWingHits = new Set<number>();
  let hit = 0, sideHit = 0, wingFirst = 0, walls = 0, turns = 0, reversals = 0, packed = 0, sampled = 0, maxWidth = 0;
  let frontCommands = 0, supportCommands = 0, flankCommands = 0;
  b.events.subscribe(event => {
    if (event.type !== "attackHit" || event.amount <= 0 || event.sourceId === null || event.targetId === null) return;
    const u = b.store.get(event.sourceId), foe = b.store.get(event.targetId);
    if (!u || !foe || u.team !== 0) return;
    hit++;
    if (Math.abs(u.x - foe.x) > 1.1 * Math.abs(u.y - foe.y)) {
      sideHit++;
      wingFirst ||= event.tick;
    }
    if (wingWalkers.has(u.id) || realShoulder.has(u.id)) wingHits.add(u.id);
    if (wingWalkers.has(u.id)) commandedWingHits.add(u.id);
  });
  session.applyCurrentCommands();
  while (b.tick < 320 && b.acceptsCommands) {
    b.step();
    const allies = blue.filter(u => u.hp > 0), enemies = red.filter(u => u.hp > 0);
    const detail = new Map((b.describeContactLine() ?? []).map(order => [order.id, order]));
    if (hit && allies.length) maxWidth = Math.max(maxWidth, Math.max(...allies.map(u => u.x)) - Math.min(...allies.map(u => u.x)));
    for (const u of units) {
      const prev = last[u.id], dx = u.x - prev.x, dy = u.y - prev.y, turn = angleDelta(u.heading, prev.heading);
      if (u.hp > 0 && !b.terrain.canMove(prev, u, u.stats.radius)) walls++;
      if (u.team === 0 && u.hp > 0) {
        const order = detail.get(u.id);
        if (order?.row === 1) frontCommands++;
        if (order?.row === 2) supportCommands++;
        if (order?.role === "outer") {
          flankCommands++;
          if (u.moving && Math.hypot(dx, dy) > .25) wingWalkers.add(u.id);
        }
        const near = enemies.filter(e => distance(u, e) < 55);
        if (near.length && u.moving && (u.x > right + u.stats.radius || u.x < left - u.stats.radius) && dy < -.3)
          realShoulder.add(u.id);
        if (hit && near.length) {
          if (turn * prev.turn < -.005) turns++;
          if (dx * prev.dx + dy * prev.dy < -.12) reversals++;
          const column = allies.filter(v => Math.abs(u.x - v.x) <= u.stats.radius * 1.6);
          const leadingY = Math.min(...column.map(v => v.y));
          sampled++;
          if (u.y - leadingY > u.stats.radius * 3.8 && !u.moving && u.attackAt < 0) packed++;
        }
      }
      Object.assign(prev, { x: u.x, y: u.y, heading: u.heading, turn, dx, dy });
    }
  }
  session.dispose();
  return { hit, sideHit, wingFirst, turns, reversals, walls, packed, packedPct: round(100 * packed / (sampled || 1)),
    maxWidth: round(maxWidth), wingWalkers: wingWalkers.size, realShoulder: realShoulder.size, wingHits: wingHits.size,
    commandedWingHits: commandedWingHits.size, frontCommands, supportCommands, flankCommands,
    redLoss: red.filter(u => u.hp <= 0).length };
}

it("sizes the physical face by body-width stations, not by the number of rear soldiers", () => {
  const unit = (id: number, x: number, y: number) => ({ id, x, y, stats: { radius: 5 } }) as Soldier;
  const friends = Array.from({ length: 12 }, (_, i) => unit(i, 0, 20 + i * 3));
  const forward = { x: 0, y: -1 }, side = { x: 1, y: 0 };
  const open = { isFree: () => true, canAttack: () => true };
  const one = twoRankFront(friends, [unit(30, 0, 0)], forward, side, 0, 60, 5, 12, open)!;
  const two = twoRankFront(friends, [unit(30, 0, 0), unit(31, 11, 0)], forward, side, 0, 60, 5, 12, open)!;
  expect([...one.ranks.values()]).toEqual([1, 2]);
  expect(two.ranks.size).toBeGreaterThan(one.ranks.size);
  expect(two.right - two.left).toBeGreaterThan(one.right - one.left);
  expect(twoRankFront(friends, [unit(30, 0, 0)], forward, side, 0, 60, 5, 12,
    { ...open, isFree: () => false })).toBeUndefined();
});

it("changes only movement speed outside the explicit 25v75 showcase policy", () => {
  const a = pressurePlaytestConfiguration.rules, same = twoRankComparisonConfiguration.rules, fast = twoRankPlaytestConfiguration.rules;
  expect(same.unitProfiles).toEqual(a.unitProfiles);
  expect(same.balance).toEqual(a.balance);
  expect(fast.balance).toEqual({ ...same.balance, squadAdvance: same.balance.squadAdvance * 1.05 });
  for (const kind of ["infantry", "archer", "spearman", "cavalry"] as const)
    expect(fast.unitProfiles[kind]).toEqual({ ...same.unitProfiles[kind], speed: same.unitProfiles[kind].speed * 1.05 });
  const normal = new ScenarioBattle(twoRankScenario("A"));
  const staged = new ScenarioBattle(twoRankScenario("E"));
  const prior = new ScenarioBattle(twoRankScenario("E", "baseline"));
  expect(staged.battle.armies.map(army => army.formations.reduce((sum, f) => sum + f.units.length - 1, 0))).toEqual([25, 75]);
  const sample = (battle: ScenarioBattle, team: 0 | 1) => battle.battle.store.units.find(u => u.team === team)!.stats;
  expect(sample(staged, 0).hp).toBeGreaterThan(sample(normal, 0).hp);
  expect(sample(staged, 1).hp).toBeLessThan(sample(normal, 1).hp);
  for (const team of [0, 1] as const)
    expect({ ...sample(staged, team), speed: sample(prior, team).speed }).toEqual(sample(prior, team));
  for (const battle of [normal, staged, prior]) battle.dispose();
});

it.each(["A", "B", "D", "E"] as const)("%s compares A.1 and A.2 first at equal speed, then at +5%", key => {
  const baseline = observe(key, "baseline"), equal = observe(key, "equal"), play = observe(key, "play");
  console.info("PHASEA2_TRACE", JSON.stringify({ key, baseline, equal, play }));
  for (const result of [equal, play]) {
    expect(result.hit).toBeGreaterThan(0);
    expect(result.frontCommands).toBeGreaterThan(0);
    expect(result.supportCommands).toBeGreaterThan(0);
    expect(result.commandedWingHits).toBeGreaterThan(0);
    expect(result.walls).toBe(0);
  }
  if (key === "B") expect(equal.packedPct).toBeLessThan(baseline.packedPct);
});

it("keeps the full simulated travel in hard terrain at playtest speed", () => {
  const result = observe("C", "play", "narrow");
  expect(result.walls).toBe(0);
  expect(result.hit).toBeGreaterThan(0);
});

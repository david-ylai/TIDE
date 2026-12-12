import { expect, it } from "vitest";
import { segmentDistance } from "../src/battle-core/contact-space";
import { behaviorOf, directionalDefense, legalThrust, type MeleeStyleId } from "../src/battle-core/melee-behavior";
import { meleeTrialConfiguration } from "../src/idlearmy/battle/runtime";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { meleeReviewScenes, meleeScenario, type MeleeCase, type MeleeLayout } from "../src/idlearmy/data/c1-scenarios";
import { makeBattle } from "./fixtures/idlearmy-movement";

function meleeTrace(key: MeleeCase, layout: MeleeLayout) {
  const session = new ScenarioBattle(meleeScenario(key, layout)), b = session.battle;
  const styles = ["sword", "shield", "pike"] as const;
  const samples = styles.map(() => [] as number[]);
  const screenHits: { id: number; tick: number; guard: number }[] = [];
  const hits = styles.map(() => [] as { tick: number; distance: number; amount: number }[]);
  const guards = [0, 0], bothTeams = new Set<number>(), attacks = new Set<string>();
  let walls = 0, invalidThrusts = 0, repeated = 0;
  const units = b.store.units;
  b.events.subscribe(e => {
    if (e.type !== "attackHit" || e.amount <= 0 || e.sourceId === null || e.targetId === null) return;
    const u = b.store.get(e.sourceId)!, v = b.store.get(e.targetId)!;
    if (!u.meleeStyle) return;
    const legal = b.terrain.attackRange(u) + v.stats.radius, gap = Math.hypot(u.x-v.x,u.y-v.y);
    const strike = `${u.id}:${e.attackId}:${v.id}`;
    if (attacks.has(strike)) repeated++;
    attacks.add(strike);
    hits[styles.indexOf(u.meleeStyle)].push({ tick: b.tick, distance: gap, amount: e.amount });
    bothTeams.add(u.team);
    if (v.meleeStyle === "shield" && v.hp > 0) {
      const factor = directionalDefense(behaviorOf(b.configuration.rules, v), v, u);
      if (factor < 1 && e.amount < u.stats.damage * (1 - v.stats.armor)) guards[0]++;
      if (factor === 1 && Math.abs(e.amount - u.stats.damage * (1 - v.stats.armor)) < .001) guards[1]++;
    }
    if (u.meleeStyle !== "pike") return;
    if (gap > legal || !b.terrain.canAttack(u, v, false) || !legalThrust(behaviorOf(b.configuration.rules, u), u, v, b.index)) invalidThrusts++;
    const guard = units.find(a => a.hp > 0 && a.team === u.team && a.squad !== u.squad && a.meleeStyle === "shield" &&
      Math.hypot(a.x - u.x, a.y - u.y) < gap && Math.hypot(a.x - v.x, a.y - v.y) < gap &&
      segmentDistance(u, v, a) < a.stats.radius &&
      (a.x-u.x)*(v.x-u.x) + (a.y-u.y)*(v.y-u.y) > 0);
    if (guard && u.team === 0) screenHits.push({ tick: b.tick, id: u.id, guard: guard.id });
  });
  const starting = units.map(u => [u.kind, u.meleeStyle, u.formationId, u.stats]);
  while (b.tick < 900 && b.acceptsCommands) {
    const prior = units.map(u => ({ x: u.x, y: u.y }));
    session.advance();
    units.forEach((u, i) => { if (u.hp > 0 && !b.terrain.canMove(prior[i], u, u.stats.radius)) walls++; });
    if (b.tick % 10 === 0 && b.tick > 50) for (const squad of b.squads) {
      const live = units.filter(u => u.squad === squad.id && u.hp > 0);
      if (live.length < 8 || !squad.meleeStyle) continue;
      const xs = live.map(u => u.x).sort((a, z) => a - z);
      samples[styles.indexOf(squad.meleeStyle)].push(xs[Math.floor((xs.length - 1) * .9)] - xs[Math.floor((xs.length - 1) * .1)]);
    }
  }
  const avg = (xs: number[]) => +(xs.reduce((a, x) => a + x, 0) / Math.max(1, xs.length)).toFixed(2);
  const result = { tick: b.tick, settled: b.result?.reason, dead: [...b.store.dead], walls, repeated, invalidThrusts,
    hits: hits.map(rows => ({ count: rows.length, first: rows[0]?.tick, gap: avg(rows.map(h => h.distance)),
      maxGap: Math.max(0, ...rows.map(h => h.distance)),
      beyondSword: rows.filter(h => h.distance > b.configuration.rules.unitProfiles.infantry.range + 4.6).length })),
    screen: { hits: screenHits.length, users: [...new Set(screenHits.map(e => e.id))], first: screenHits[0]?.tick,
      last: screenHits.at(-1)?.tick, events: screenHits },
    breadth: samples.map(avg), guards, teams: bothTeams.size, starting };
  session.dispose();
  return result;
}

it.each(meleeReviewScenes)("$id: deploys the same units differently and executes legal real combat", ({ id }) => {
  const a = meleeTrace(id, "standard"), b = meleeTrace(id, "alternate");
  expect(b.starting).toEqual(a.starting);
  expect(meleeScenario(id, "standard").armies[0].positions).not.toEqual(meleeScenario(id, "alternate").armies[0].positions);
  for (const { starting, ...result } of [a, b]) {
    console.info("C1_COMBAT", id, JSON.stringify({ ...result, combatants: starting.length }));
    expect(result.walls + result.repeated + result.invalidThrusts).toBe(0);
    expect(result.teams).toBe(2);
  }
  if (id === "C1") {
    expect(a.hits[1].count).toBeGreaterThan(10);
    expect(a.guards[0]).toBeGreaterThan(5);
    expect(a.breadth[1]).toBeLessThan(a.breadth[0]);
  } else if (id === "C2") {
    // Observe sustained strikes beyond sword reach, not an arbitrary mean-gap
    // margin after the faster enemy has already closed the distance.
    expect(a.hits[2].gap).toBeGreaterThan(a.hits[0].gap);
    expect(a.hits[2].beyondSword).toBeGreaterThan(10);
    expect(a.hits[2].first!).toBeLessThan(a.hits[0].first!);
  } else {
    expect(a.screen.users.length).toBeGreaterThan(1);
    expect(a.screen.last! - a.screen.first!).toBeGreaterThan(12);
    expect(a.screen.hits).toBeGreaterThan(b.screen.hits);
  }
}, 30000);

it("C.1 shield has a frontal defense only; a live body in the opposing lane blocks a pike thrust", () => {
  const b = makeBattle([{ kind: "spearman", x: 480, y: 604 }], [{ kind: "shield", x: 480, y: 424 }],
    { configuration: meleeTrialConfiguration });
  const [pike, shield, enemy] = [b.store.units[0], b.store.units[11], b.store.units[12]];
  const style = (id: MeleeStyleId) => b.configuration.rules.meleeBehaviors?.[id];
  const front = { x: shield.x + Math.sin(shield.heading) * 10, y: shield.y - Math.cos(shield.heading) * 10 };
  expect(directionalDefense(style("shield"), shield, front)).toBe(.8);
  expect(directionalDefense(style("shield"), shield, { x: 2*shield.x-front.x, y: 2*shield.y-front.y })).toBe(1);
  const shieldOrigin = { x: shield.x, y: shield.y };
  pike.x = shieldOrigin.x; pike.y = shieldOrigin.y + 24;
  enemy.x = shieldOrigin.x; enemy.y = shieldOrigin.y + 12;
  b.index.rebuild(b.store.units);
  expect(legalThrust(style("pike"), pike, shield, b.index)).toBe(false);
  enemy.x += 20;
  b.index.rebuild(b.store.units);
  expect(legalThrust(style("pike"), pike, shield, b.index)).toBe(true);
});

it("C.1 range does not allow a pike to strike through a solid wall", () => {
  const run = (barrier: boolean) => {
    const b = makeBattle([{ kind: "spearman", x: 480, y: 540 }], [{ kind: "infantry", x: 480, y: 502 }],
      { configuration: meleeTrialConfiguration });
    if (barrier) expect(b.changeTestBlockers([{ x: 400, y: 514, width: 160, height: 12 }])).toBe(true);
    let hits = 0, blockedHits = 0;
    b.events.subscribe(e => {
      if (e.type !== "attackHit" || e.sourceId === null || e.targetId === null) return;
      const source = b.store.get(e.sourceId)!, target = b.store.get(e.targetId)!;
      hits++;
      if (!b.terrain.canAttack(source, target, false)) blockedHits++;
    });
    for (let i = 0; i < 25; i++) b.step();
    expect(blockedHits).toBe(0);
    return hits;
  };
  expect(run(false)).toBeGreaterThan(0);
  expect(run(true)).toBe(0);
});

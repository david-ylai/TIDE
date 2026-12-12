import { expect, it } from "vitest";
import { archerScenario, type ArcherCase } from "../src/idlearmy/data/c2-scenarios";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { meleeTrialConfiguration } from "../src/idlearmy/battle/runtime";

function observe(key: ArcherCase, front = false) {
  const session = new ScenarioBattle(archerScenario(key, front)), b = session.battle;
  const arrows = new Map<number, number>(), people = new Set<number>(), hitWaves = new Map<number, number>();
  const move = new Map<number, number>(), maximumIdle = new Map<number, number>(), idle = new Map<number, number>();
  const retargetLatencies: number[] = [], deaths = new Map<number, number>();
  let launches = 0, hits = 0, retreat = 0, offHill = 0, nearHits = 0, walls = 0, directBack = 0,
    firstLaunch = 0, firstHit = 0, firstMelee = 0, openingDamage = 0, illegalHits = 0, minFlight = Infinity,
    posthumousHits = 0, minRejoinY = Infinity, lastRejoinY = Infinity, backWhileLegal = 0, firstWaveCleared = 0;
  let preShieldLossHits = 0, firstShieldLoss = 0, firstBowLoss = 0;
  const units = b.store.units, bows = units.filter(u => u.kind === "archer");
  b.events.subscribe(e => {
    if (e.type === "death" && e.targetId !== null) {
      deaths.set(e.targetId, b.tick);
      const dead = b.store.get(e.targetId)!;
      if (dead.meleeStyle === "shield") firstShieldLoss ||= b.tick;
      if (dead.kind === "archer") firstBowLoss ||= b.tick;
    }
    const u = e.sourceId === null ? undefined : b.store.get(e.sourceId);
    const v = e.targetId === null ? undefined : b.store.get(e.targetId);
    if (e.type === "attackHit" && u?.kind !== "archer" && e.amount > 0) firstMelee ||= b.tick;
    if (u?.kind !== "archer" || !v) return;
    if (e.type === "projectileLaunched") {
      launches++; firstLaunch ||= b.tick;
      arrows.set(e.impactId, b.tick);
    }
    if (e.type === "attackHit" && e.amount > 0 && e.impactId !== null) {
      hits++; firstHit ||= b.tick;
      people.add(u.id); hitWaves.set(v.squad, hitWaves.get(v.squad) ?? b.tick);
      if (!firstMelee) openingDamage += e.amount;
      if (!firstShieldLoss) preShieldLossHits++;
      if (u.hp <= 0) posthumousHits++;
      if (Math.hypot(v.x - u.x, v.y - u.y) <= 24) nearHits++;
      const launched = arrows.get(e.impactId);
      if (launched === undefined || launched >= b.tick) illegalHits++;
      else minFlight = Math.min(minFlight, b.tick - launched);
    }
  });
  const invalidSince = new Map<number, number>(), levels = new Set<number>(), rejoinSamples: { tick: number; y: number }[] = [];
  for (let t = 0; t < 1000 && b.acceptsCommands; t++) {
    const prev = units.map(u => ({ x: u.x, y: u.y, target: u.target }));
    const visible = new Map(bows.filter(u => u.hp > 0).map(u => [u.id,
      b.index.nearby(u.x, u.y, b.terrain.attackRange(u), 1).filter(v => v.hp > 0 &&
        Math.hypot(v.x-u.x,v.y-u.y) <= b.terrain.attackRange(u) + v.stats.radius && b.terrain.canAttack(u,v,true))
        .sort((a,v)=> Math.hypot(a.x-u.x,a.y-u.y)-Math.hypot(v.x-u.x,v.y-u.y) || a.id-v.id)
        .map(v => ({ x: v.x, y: v.y }))[0]]));
    session.advance();
    for (const u of bows) {
      if (u.hp <= 0) continue;
      const old = prev[u.id], walked = Math.hypot(u.x - old.x, u.y - old.y);
      if (!b.terrain.canMove(old, u, u.stats.radius)) walls++;
      if (u.garrison) {
        levels.add(b.terrain.attackRange(u));
        if (b.terrain.elevation(u) < .95) offHill++;
      }
      if (u.ranged?.mode === "retreating") retreat++;
      if (u.moving) {
        move.set(u.id, (move.get(u.id) ?? 0) + walked);
        if (u.team === 0 && (u.intendedTravel?.y ?? 0) > .2) directBack++;
        const enemy = visible.get(u.id), travel = u.intendedTravel;
        if (enemy && travel && (enemy.x-old.x)*travel.x+(enemy.y-old.y)*travel.y < -2) backWhileLegal++;
      }
      if (old.target >= 0 && deaths.has(old.target) && !invalidSince.has(u.id)) invalidSince.set(u.id, b.tick);
      if (u.target >= 0 && u.target !== old.target && invalidSince.has(u.id)) {
        retargetLatencies.push(b.tick - invalidSince.get(u.id)!);
        invalidSince.delete(u.id);
      }
      const legal = b.index.nearby(u.x, u.y, b.terrain.attackRange(u), 1).some(v => v.hp > 0 &&
        Math.hypot(v.x-u.x,v.y-u.y) <= b.terrain.attackRange(u) + v.stats.radius && b.terrain.canAttack(u,v,true));
      const stop = legal && u.cooldown <= b.time && u.attackAt < 0 && walked < .1;
      const length = stop ? (idle.get(u.id) ?? 0) + 1 : 0;
      idle.set(u.id, length); maximumIdle.set(u.id, Math.max(length, maximumIdle.get(u.id) ?? 0));
    }
    if (!firstWaveCleared && units.every(u => u.squad !== 1 || u.hp <= 0)) firstWaveCleared = b.tick;
    if (b.tick % 20 === 0) {
      const live = bows.filter(u => u.hp > 0);
      if (live.length) rejoinSamples.push({ tick: b.tick, y: live.reduce((sum,u)=>sum+u.y,0)/live.length });
    }
  }
  const wave = [...hitWaves.values()];
  if (wave.length > 1) {
    const points = rejoinSamples.filter(p => p.tick >= firstWaveCleared && p.tick <= wave[1]);
    minRejoinY = points[0]?.y ?? Infinity; lastRejoinY = points.at(-1)?.y ?? Infinity;
  }
  const result = { key, front, tick: b.tick, launches, hits, people: people.size, retreat, directBack, backWhileLegal, nearHits,
    firstLaunch, firstHit, firstMelee, openingDamage: +openingDamage.toFixed(2), minFlight, illegalHits, offHill, walls,
    hitWaves: [...hitWaves], move: [...move.values()].reduce((a,v)=>a+v,0), posthumousHits,
    firstShieldLoss, firstBowLoss, preShieldLossHits, bowDead: bows.filter(u => u.hp <= 0).length,
    garrison: bows.filter(u => u.garrison).length, levels: [...levels], firstWaveCleared, minRejoinY, lastRejoinY,
    worstIdle: Math.max(0, ...maximumIdle.values()), reacquire: retargetLatencies.sort((a,v)=>a-v),
    rejoinSamples };
  expect(bows[0].stats).toEqual(meleeTrialConfiguration.rules.unitProfiles.archer);
  session.dispose();
  return result;
}

it.each(["R1", "R2", "R3", "R4", "R5"] as const)("%s delivers real legal projectiles without ranged retreat", key => {
  const a = observe(key);
  console.info("C2_TRACE", JSON.stringify(a));
  expect(a.hits).toBeGreaterThan(15);
  expect(a.people).toBeGreaterThan(8);
  expect(a.retreat + a.backWhileLegal + a.offHill + a.illegalHits + a.walls).toBe(0);
  expect(a.worstIdle).toBeLessThan(3);
  expect(a.minFlight).toBeGreaterThan(0);
  if (key === "R1") {
    expect(a.nearHits).toBeGreaterThan(0);
    expect(a.openingDamage).toBeGreaterThan(0);
  }
  if (key === "R2") expect(a.preShieldLossHits).toBeGreaterThan(5);
  if (key === "R3") {
    const forward = observe(key, true);
    console.info("C2_TRACE", JSON.stringify(forward));
    expect(forward.firstLaunch).toBeLessThan(a.firstLaunch);
    expect(forward.firstBowLoss || Infinity).toBeLessThan(a.firstBowLoss || Infinity);
  }
  if (key === "R4") {
    expect(a.garrison).toBe(16);
    expect(a.levels).toEqual([345]);
  }
  if (key === "R5") {
    expect(a.hitWaves.length).toBe(2);
    expect(a.lastRejoinY).toBeLessThan(a.minRejoinY - 20);
  }
}, 30000);

import { expect, it } from "vitest";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { cavalryScenario, type CavalryCase } from "../src/idlearmy/data/c3-scenarios";
import { meleeTrialConfiguration } from "../src/idlearmy/battle/runtime";
import { segmentDistance } from "../src/battle-core/contact-space";
import { createCharge } from "../src/battle-core/charge";
import { createTiming } from "../src/battle-core/timing";
import { mountedRejoin } from "../src/idlearmy/battle/runtime";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";

function observe(key: CavalryCase, outer = false, officerDown = false, rejoin = false) {
  const scene = cavalryScenario(key, outer);
  const input = rejoin ? withBattleRules(scene, mountedRejoin) : scene;
  const session = new ScenarioBattle(officerDown ? { ...input, commands: [{
    type: "officerDown", tick: 17, armyId: "blue", formationId: input.armies[0].progress.formations.at(-1)!.id, expectedAccepted: true,
  }] } : input);
  const b = session.battle, units = b.store.units, riders = units.filter(u => u.kind === "cavalry");
  const impacts = new Map<number, number>(), normal = new Set<number>(), started = new Set<number>(), blocked = new Set<number>();
  const actualStyles = new Set<string>(), windingNearby = new Map<number, number>(), strikes = new Set<string>();
  const retiredOnImpact = new Map<number, number>();
  const sustained = new Map<number, number[]>();
  const bodySamples: { tick: number; x: number; y: number; speed: number; heading?: number; target?: number; side?: number }[] = [];
  const delays: number[] = [], directions: number[] = [], screenHits: number[] = [];
  const chargeDamage: number[] = [];
  let repeats = 0, raid = 0, regularKnockback = 0, maxPush = 0, hitArcher = 0, firstArcher = 0, firstBows = 0,
    projectedDiagonal = 0, firstRoute = 0, firstReady = 0, firstCharge = 0, firstOrdinary = 0, walls = 0,
    maxSpeed = 0, allOrdinary = 0, atContact = 0, badBowPath = 0, blueArmedAfterLoss = 0, lastImpactAlive = 0;
  const nearestRed = () => units.filter(u => u.team === 1 && u.kind !== "archer" && u.hp > 0);
  const commandedBlue = () => b.squads.find(s => s.team === 0 && s.kind === "cavalry");
  b.events.subscribe(e => {
    const u = e.sourceId === null ? undefined : b.store.get(e.sourceId), v = e.targetId === null ? undefined : b.store.get(e.targetId);
    if (e.type === "chargeBlocked" && v?.kind === "cavalry") {
      blocked.add(v.id);
      if (u) {
        const dx=v.x-u.x,dy=v.y-u.y;
        directions.push((Math.sin(u.heading)*dx-Math.cos(u.heading)*dy)/(Math.hypot(dx,dy)||1));
      }
    }
    if (u?.kind === "archer" && e.type === "attackHit" && e.amount > 0) firstBows ||= b.tick;
    if (e.type === "attackHit" && e.amount > 0 && u && v) {
      actualStyles.add(`${u.team}:${u.meleeStyle ?? u.kind}`);
      if (u.kind === "spearman" && v.team !== u.team) {
        const length = Math.hypot(u.x-v.x,u.y-v.y);
        if (units.some(f => f.team === u.team && f.meleeStyle === "shield" && f.squad !== u.squad && f.hp > 0 &&
          Math.hypot(f.x-u.x,f.y-u.y)<length && Math.hypot(f.x-v.x,f.y-v.y)<length &&
          segmentDistance(u,v,f)<f.stats.radius)) screenHits.push(b.tick);
      }
      if (u.kind === "cavalry") {
        const k = `${u.id}:${e.attackId}:${v.id}`;
        if (strikes.has(k)) repeats++;
        strikes.add(k);
        if (v.kind === "archer" && u.team === 0) { hitArcher++; firstArcher ||= b.tick; }
      }
    }
    if (u?.kind !== "cavalry") return;
    if (e.type === "chargeReady") { started.add(u.id); if (u.team === 0) firstReady ||= b.tick; }
    if (e.type === "chargeImpact") {
      impacts.set(u.id, (impacts.get(u.id) ?? 0) + 1);
      if (u.team === 0) firstCharge ||= b.tick;
    }
    if (e.type === "damage" && e.observation) {
      if (e.observation.charge) {
        chargeDamage.push(e.amount);
        const { source, target } = e.observation;
        atContact = Math.max(atContact, Math.hypot(source.x-target.x,source.y-target.y));
        retiredOnImpact.set(u.id, b.tick);
      }
      else {
        allOrdinary++;
        if (u.team === 0) firstOrdinary ||= b.tick;
        if (impacts.has(u.id) || blocked.has(u.id)) {
          normal.add(u.id);
          const times = sustained.get(u.id) ?? [];
          times.push(b.tick); sustained.set(u.id, times);
        }
      }
      if (v) windingNearby.set(v.id, e.observation.charge ? b.tick : -b.tick);
    }
    if (e.type === "knockback" && v) {
      if (windingNearby.get(v.id) === b.tick) maxPush = Math.max(maxPush, e.amount);
      if (windingNearby.get(v.id) === -b.tick && e.amount > .01) regularKnockback++;
    }
  });
  for (let t = 0; t < 800 && b.acceptsCommands; t++) {
    const old = units.map(u => ({ x: u.x, y: u.y }));
    session.advance();
    if (officerDown && b.tick > 18) blueArmedAfterLoss = Math.max(blueArmedAfterLoss,
      riders.filter(u => u.team === 0 && u.hp > 0 && u.chargeArmed).length);
    for (const u of riders) {
      if (u.hp <= 0) continue;
      const p = old[u.id], motion = Math.hypot(u.x-p.x,u.y-p.y);
      if (u.raid?.phase === "outward" || u.raid?.phase === "reform" || u.recharge) raid++;
      if (!b.terrain.canMove(p, u, u.stats.radius)) walls++;
      if (u.moving && u.team === 0) maxSpeed = Math.max(maxSpeed, motion * b.hz);
      if (u.chargeSpent && u.chargeArmed) repeats++;
    }
    const group = commandedBlue(), cmd = group?.regimentId && b.regimentalFormation.commands.get(group.regimentId);
    if (cmd && cmd.flankManeuver?.phase === "march") {
      firstRoute ||= b.tick;
      const direction = { x: cmd.destination.x - cmd.center.x, y: cmd.destination.y - cmd.center.y };
      if (Math.abs(direction.x) > 5 && Math.abs(direction.y) > 5) projectedDiagonal++;
    }
    if (key === "K6") {
      const red = nearestRed();
      if (red.length > 12 && riders.some(u => u.team === 0 && u.hp > 0 && u.y < 481 &&
          red.some(v=>Math.abs(v.x-u.x)<14 && v.y>u.y + 12))) badBowPath++;
    }
    if (cmd && b.tick % 15 === 0) bodySamples.push({ tick: b.tick, x: cmd.center.x, y: cmd.center.y,
      speed: +maxSpeed.toFixed(2), heading: cmd.heading, target: cmd.targetSquad, side: cmd.flankManeuver?.side });
    if (cmd && !cmd.flankManeuver && cmd.waiting) delays.push(b.tick);
  }
  lastImpactAlive = riders.filter(u => u.hp > 0 && retiredOnImpact.has(u.id)).length;
  const result = { key, outer, tick: b.tick, result: b.result?.reason ?? null, total: units.length, alive: [...b.store.alive],
    kinds: [...actualStyles], blueImpact: [...impacts.keys()].filter(id=>b.store.get(id)?.team===0).length,
    impacts: [...impacts.values()].reduce((a,v)=>a+v,0), repeatedImpacts: [...impacts.values()].filter(n=>n>1).length,
    blocked: blocked.size, normal: normal.size, allOrdinary, chargeDamage: +chargeDamage.reduce((a,v)=>a+v,0).toFixed(2),
    maxPush, regularKnockback, repeats, raid, hitArcher, firstArcher, firstBows, firstRoute, firstReady, firstCharge,
    firstOrdinary, projectedDiagonal, walls, maxSpeed, riderSpeed: riders[0].stats.speed, atContact, badBowPath,
    minBraceDot: directions.length ? Math.min(...directions) : null,
    stationaryCommandTicks: delays.length, shieldPikeHits: screenHits.length, blueArmedAfterLoss, lastImpactAlive,
    followThrough: [...sustained].map(([id, ticks]) => ({ id, ticks, charge: retiredOnImpact.get(id) })), bodySamples };
  expect(riders[0].stats).toEqual(meleeTrialConfiguration.rules.unitProfiles.cavalry);
  session.dispose();
  return result;
}

it.each(["K1", "K2", "K3", "K4", "K5", "K6", "M1"] as const)(
  "%s validates a single legal opening charge and actual follow-through", key => {
    const a = observe(key);
    console.info("C3_TRACE", JSON.stringify(a));
    expect(a.walls + a.raid + a.repeatedImpacts + a.repeats + a.regularKnockback + a.badBowPath).toBe(0);
    expect(a.allOrdinary).toBeGreaterThan(3);
    if (key === "K1" || key === "K2") {
      expect(a.blueImpact).toBeGreaterThan(2);
      const waves = a.followThrough.filter(row => row.charge !== undefined && row.ticks.every(t=>t>row.charge!));
      expect(waves.length).toBeGreaterThanOrEqual(2);
      // The archer case leaves enough survivors to measure multiple weapon cycles.
      // In the sword case do not require killed front riders to attack again.
      if (key === "K2") expect(waves.some(row => row.ticks.length >= 2 && row.ticks.at(-1)! - row.ticks[0] >= 12)).toBe(true);
      if (key === "K1") expect(a.maxPush).toBeGreaterThan(0);
      expect(a.atContact).toBeLessThan(16);
      expect(a.maxSpeed).toBeGreaterThan(a.riderSpeed);
    }
    if (key === "K3") {
      expect(a.firstRoute).toBeGreaterThan(0);
      expect(a.projectedDiagonal).toBeGreaterThan(5);
      expect(a.hitArcher).toBeGreaterThan(3);
    }
    if (key === "K4") {
      const alternate = observe(key, true);
      console.info("C3_TRACE", JSON.stringify(alternate));
      expect(alternate.total).toBe(a.total);
      expect(alternate.firstArcher || Infinity).toBeLessThan(a.firstArcher || Infinity);
      expect(alternate.walls + alternate.raid + alternate.repeatedImpacts).toBe(0);
    }
    if (key === "K5") {
      expect(a.blocked).toBeGreaterThan(0);
      expect(a.minBraceDot!).toBeGreaterThan(.5);
    }
    if (key === "K6") expect(a.blueImpact).toBeLessThan(5);
    if (key === "M1") {
      expect(a.total).toBe(150);
      expect(a.kinds.length).toBe(10);
      expect(a.impacts).toBeGreaterThan(0);
      expect(a.normal).toBeGreaterThan(0);
      expect(a.shieldPikeHits).toBeGreaterThan(0);
      const withoutLeader = observe(key, false, true);
      console.info("C3_OFFICER", JSON.stringify(withoutLeader));
      expect(withoutLeader.blueArmedAfterLoss).toBeGreaterThan(3);
      expect(withoutLeader.allOrdinary).toBeGreaterThan(30);
      const commandLoss = observe("K1", false, true);
      console.info("C3_OFFICER_OPEN", JSON.stringify(commandLoss));
      expect(commandLoss.blueImpact).toBeGreaterThan(0);
      expect(commandLoss.allOrdinary).toBeGreaterThan(10);
    }
  }, 40000);

it("C.3.2 mixed formation still supports over shields and fights after officer loss", () => {
  for (const lost of [false,true]) {
    const a=observe("M1",false,lost,true);
    console.info("C32_MIX",JSON.stringify(a));
    expect(a.total).toBe(150);
    expect(a.kinds.length).toBe(10);
    expect(a.shieldPikeHits).toBeGreaterThan(0);
    expect(a.blueImpact).toBeGreaterThan(0);
    expect(a.allOrdinary).toBeGreaterThan(30);
    expect(a.repeats+a.raid+a.walls+a.regularKnockback).toBe(0);
  }
},30000);

it("C.3 pike brace rejects a flank or a pike not yet braced", () => {
  const session = new ScenarioBattle(cavalryScenario("K5"));
  const { battle } = session, { rules } = battle.configuration;
  const charge = createCharge(rules, createTiming(rules));
  const pike = { ...battle.store.units.find(u => u.kind === "spearman")!, x: 0, y: 0,
    heading: 0, moving: false, brace: { heading: 0, readyAt: 1 } };
  const rider = { ...battle.store.units.find(u => u.kind === "cavalry")!, x: 0, y: -18 };
  expect(charge.isBracedAgainst(pike, rider, 1)).toBe(true);
  expect(charge.isBracedAgainst(pike, rider, .95)).toBe(false);
  expect(charge.isBracedAgainst(pike, { ...rider, x: 18, y: 0 }, 1)).toBe(false);
  session.dispose();
});

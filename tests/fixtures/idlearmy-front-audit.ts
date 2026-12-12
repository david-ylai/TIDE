import type { Point, Soldier } from "../../src/battle-core/domain";
import type { ArmyBattle } from "../../src/idlearmy/battle/army-battle";
import { ScenarioBattle } from "../../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../../src/idlearmy/battle/scenario";
import { bodyPathClear } from "../../src/battle-core/contact-space";

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const angles = Array.from({ length: 12 }, (_, i) => i * Math.PI / 6);
const attacks = (u: Soldier, v: Soldier, b: ArmyBattle) => v.hp > 0 && u.team !== v.team &&
  distance(u, v) <= b.terrain.attackRange(u) + v.stats.radius && b.terrain.canAttack(u, v, false);

/** Independent positive witnesses, not a proof that an unobserved route is impossible. */
export function opportunity(u: Soldier, b: ArmyBattle, extended: boolean) {
  if (u.kind === "archer") {
    const enemies = b.store.units.filter(v => v.team !== u.team && v.hp > 0);
    const direct = enemies.find(v => distance(u,v) <= b.terrain.attackRange(u) + v.stats.radius && b.terrain.canAttack(u,v,true));
    if (direct) return { mode: "strike" as const, foe: direct.id };
    for (const angle of angles) {
      const end = { x: u.x + 8 * Math.cos(angle), y: u.y + 8 * Math.sin(angle) };
      const foe = enemies.find(v => distance(end,v) + 4 < distance(u,v));
      if (foe && !u.garrison && b.terrain.canMove(u,end,u.stats.radius) &&
          bodyPathClear(u,end,b.index,true,u,true,b.configuration.rules.balance.softCollision,b.terrain.opposingPathScale))
        return { mode: "route" as const, foe: foe.id, end };
    }
    return null;
  }
  const reach = b.terrain.attackRange(u);
  const foes = b.index.nearby(u.x, u.y, 62, u.team === 0 ? 1 : 0)
    .filter(v => v.hp > 0 && distance(u, v) <= 62).sort((a, b) => distance(a, u) - distance(b, u) || a.id - b.id);
  const direct = foes.find(v => attacks(u, v, b));
  if (direct) return { mode: "strike" as const, foe: direct.id } ;
  const clear = (from: Point, to: Point) => b.terrain.canMove(from, to, u.stats.radius) &&
    bodyPathClear(u, to, b.index, true, from, true, b.configuration.rules.balance.softCollision, b.terrain.opposingPathScale);
  for (const foe of foes.slice(0, 4)) {
    const offset = reach + foe.stats.radius - 1.25;
    for (const angle of angles) {
      const end = { x: foe.x + offset * Math.cos(angle), y: foe.y + offset * Math.sin(angle) };
      if (distance(u, end) <= 61 && b.terrain.canAttack(end, foe, false) && clear(u, end))
        return { mode: "route" as const, foe: foe.id, end };
    }
  }
  if (extended) {
    const fronts = b.index.nearby(u.x, u.y, 110, u.team).filter(a =>
      a.hp > 0 && a.id !== u.id && distance(a, u) <= 110 &&
      (a.attackAt >= 0 || attacks(a, b.store.get(a.target) ?? a, b)));
    for (const ally of fronts.sort((a, z) => distance(u, a) - distance(u, z) || a.id - z.id).slice(0, 4)) {
      for (const angle of angles) {
        const end = { x: u.x + 8 * Math.cos(angle), y: u.y + 8 * Math.sin(angle) };
        if (distance(end, ally) + 2 > distance(u, ally) || !clear(u, end)) continue;
        for (const second of angles) {
          const onward = { x: end.x + 8 * Math.cos(second), y: end.y + 8 * Math.sin(second) };
          if (distance(onward, ally) + 4 < distance(u, ally) && clear(end, onward))
            return { mode: "route" as const, foe: ally.attackTarget >= 0 ? ally.attackTarget : ally.target, end, ally: ally.id };
        }
      }
    }
  }
  return null;
}

const turnDelta = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const STALL = 20;
const edgeWitnesses = new Set([0, 1, 6, 9, 13, 19, 20, 21, 40, 115, 124]);

export function auditFront(input: BattleScenario, maximum = 2400, extended = false) {
  const s = new ScenarioBattle(input), b = s.battle, units = b.store.units;
  const trails = new Map<number, { start: number; max: number; count: number; resolved: number; hits: number;
    opportunity?: "route" | "strike"; witness?: unknown; recoveryAt?: number }>();
  const timeline: unknown[] = [], contacts = new Map<number, number>(), cleared = new Map<number, number>();
  const impacts: { tick: number; id: number; target: number; team: number; from: number; to: number }[] = [];
  const attacksSeen = new Set<string>(), matchup = new Map<string, { first: number; last: number; hits: number; alongX: number }>();
  const engaged = new Set<number>();
  const stale = new Map<number, { tick: number; move?: number; attack?: number; target: number }>();
  const transitions: { id: number; squad: number; tick: number; target: number; move?: number; attack?: number }[] = [];
  const axes = new Map<number, Point>(), axisChanges: { tick: number; squad: number; from: Point; to: Point }[] = [];
  let walls = 0, repeat = 0, turns = 0, reversals = 0, cancellations = 0, maxStrikeWait = 0;
  let longestSilence = 0, silence = 0, lastImpact = 0, sampledIdle = 0, severe = 0;
  const lastMotion = new Map<number, { x: number; y: number; turn: number }>();
  const perUnit = new Map<number, unknown[]>();
  const lastHits = new Map<number, number>();
  b.events.subscribe(e => {
    if (e.type === "attackCancelled") cancellations++;
    if (e.type !== "attackHit" || e.amount <= 0 || e.sourceId === null || e.targetId === null) return;
    const u = b.store.get(e.sourceId)!, foe = b.store.get(e.targetId)!;
    const key = `${e.sourceId}:${e.attackId}:${e.targetId}`;
    if (attacksSeen.has(key)) repeat++;
    attacksSeen.add(key);
    lastImpact = b.tick;
    lastHits.set(u.id, b.tick);
    impacts.push({ tick: b.tick, id: u.id, target: foe.id, team: u.team, from: u.squad, to: foe.squad });
    const route = matchup.get(`${u.squad}:${foe.squad}`) ?? { first: b.tick, last: b.tick, hits: 0, alongX: 0 };
    route.hits++; route.last = b.tick;
    if (Math.abs(u.x - foe.x) > Math.abs(u.y - foe.y)) route.alongX++;
    matchup.set(`${u.squad}:${foe.squad}`, route);
    const trace = stale.get(u.id);
    if (trace && foe.id !== trace.target) {
      trace.attack = b.tick;
      transitions.push({ id: u.id, squad: u.squad, ...trace });
      stale.delete(u.id);
    }
    const wait = trails.get(u.id);
    if (wait?.recoveryAt !== undefined) { wait.hits++; delete wait.recoveryAt; }
  });
  while (b.tick < maximum && b.acceptsCommands) {
    const prev = units.map(u => ({ x: u.x, y: u.y, facing: u.heading, target: u.target }));
    s.advance();
    const inspect = new Map((b.describeContactLine() ?? []).map(o => [o.id, o]));
    const sample = { tick: b.tick, windup: 0, cooldown: 0, moving: 0, blocked: 0, freeIdle: 0 };
    let possible = false;
    for (const [i, u] of units.entries()) {
      if (u.hp <= 0) continue;
      const p = prev[i], dx = u.x - p.x, dy = u.y - p.y, motion = Math.hypot(dx, dy);
      const turn = turnDelta(u.heading, p.facing), prior = lastMotion.get(u.id);
      if (prior && prior.turn * turn < -.01) turns++;
      if (prior && prior.x * dx + prior.y * dy < -.16) reversals++;
      lastMotion.set(u.id, { x: dx, y: dy, turn });
      if (!b.terrain.canMove(p, u, u.stats.radius)) walls++;
      if (b.index.nearby(u.x, u.y, u.stats.radius, u.team).some(v => v.id > u.id && v.hp > 0 &&
          distance(u, v) < .4 * (u.stats.radius + v.stats.radius))) severe++;
      const oldTarget = b.store.get(p.target);
      if (oldTarget && (oldTarget.hp <= 0 || u.target !== p.target && !attacks(u, oldTarget, b)) && !stale.has(u.id))
        stale.set(u.id, { tick: b.tick, target: p.target });
      const lost = stale.get(u.id); if (lost && motion > .12) lost.move ??= b.tick;
      const order = inspect.get(u.id), oldAxis = axes.get(u.squad);
      if (order?.planningAxis && (!oldAxis || oldAxis.x * order.planningAxis.x + oldAxis.y * order.planningAxis.y < .82)) {
        if (oldAxis) axisChanges.push({ tick: b.tick, squad: u.squad, from: oldAxis, to: order.planningAxis });
        axes.set(u.squad, order.planningAxis);
      }
      const legal = b.index.nearby(u.x, u.y, b.terrain.attackRange(u), u.team === 0 ? 1 : 0).some(v => attacks(u, v, b));
      if (legal) { engaged.add(u.squad); if (!contacts.has(u.squad)) contacts.set(u.squad, b.tick); }
      const wait = trails.get(u.id) ?? { start: b.tick, max: 0, count: 0, resolved: 0, hits: 0 };
      trails.set(u.id, wait);
      if (u.attackAt >= 0) sample.windup++;
      else if (b.time < u.cooldown) sample.cooldown++;
      else if (motion > .12) sample.moving++;
      const coolingWithTarget = u.cooldown > b.time && (!extended || legal);
      const chance = lastImpact && (engaged.has(u.squad) || b.tick >= 80) && u.attackAt < 0 &&
        !coolingWithTarget && motion <= .12 ? opportunity(u, b, extended) : null;
      if (extended && b.tick % 5 === 0) {
        let rows = perUnit.get(u.id);
        if (!rows) perUnit.set(u.id, rows = []);
        const active = units.filter(a => a.team === u.team && a.id !== u.id && a.hp > 0 && a.attackAt >= 0);
        const frontDistance = active.reduce((min, a) => Math.min(min, distance(a, u)), Infinity);
        rows.push({ tick: b.tick, position: { x: u.x, y: u.y }, motion, chance, lastHit: lastHits.get(u.id),
          target: u.target, pending: u.attackTarget, cooldown: u.cooldown, frontDistance: Number.isFinite(frontDistance) ? frontDistance : null,
          wait: u.movementWait ?? order?.reason, intent: u.movementIntent, order: order?.point, reserved: order?.reservation,
          command: b.regimentalFormation.commands.get(u.regimentId!)?.targetSquad });
      }
      if (!chance) {
        if (sample.tick > 30 && u.attackAt < 0 && u.cooldown <= b.time && motion <= .12 && engaged.has(u.squad)) sample.blocked++;
        if (wait.count >= STALL && (motion > .12 || u.attackAt >= 0)) {
          wait.resolved++; wait.recoveryAt = b.tick;
        }
        wait.count = 0;
        continue;
      }
      possible = true;
      sample.freeIdle++; sampledIdle++;
      if (!wait.count || wait.opportunity !== chance.mode) {
        wait.start = b.tick; wait.count = 0; wait.opportunity = chance.mode;
      }
      wait.count++;
      if (chance.mode === "strike") maxStrikeWait = Math.max(maxStrikeWait, wait.count);
      if (wait.count > wait.max) {
        wait.max = wait.count;
        const command = b.regimentalFormation.commands.get(u.regimentId!);
        wait.witness = { id: u.id, squad: u.squad, tick: b.tick, start: wait.start, mode: chance.mode, foe: chance.foe,
          point: { x: u.x, y: u.y }, witnessEnd: "end" in chance ? chance.end : undefined, displacement: motion,
          target: u.target, attackAt: u.attackAt, cooldown: u.cooldown, commandTarget: command?.targetSquad,
          commandWait: command?.waiting, destination: order?.point ?? command?.destination,
          flank: command?.flankManeuver?.phase, intent: u.movementIntent, waitReason: u.movementWait, order };
      }
    }
    for (const squad of b.squads)
      if (!cleared.has(squad.id) && !squad.members.some(id => b.store.get(id)!.hp > 0)) cleared.set(squad.id, b.tick);
    if (possible && b.tick > lastImpact) silence++; else silence = 0;
    longestSilence = Math.max(longestSilence, silence);
    if (b.tick % 40 === 0) timeline.push({ ...sample, live: [...b.store.alive] });
  }
  const stalled = [...trails.values()].filter(e => e.max >= STALL);
  const result = { tick: b.tick, result: b.result?.reason ?? null, dead: [...b.store.dead], walls, repeat, severe, turns, reversals,
    cancellations, maxStrikeWait, sampledIdle, longestSilence, stalled: stalled.length,
    longest: Math.max(0, ...stalled.map(e => e.max)),
    recovered: stalled.reduce((n, s) => n + s.resolved, 0), hitAfter: stalled.reduce((n, s) => n + s.hits, 0),
    causes: stalled.map(({ max, witness, resolved, hits }) => ({ max, witness, resolved, hits })),
    contacts: Object.fromEntries(contacts), cleared: Object.fromEntries(cleared), axes: axisChanges,
    transitions, timeline, matchup: Object.fromEntries(matchup), impacts, lastImpact,
    ...(extended ? { over: [20, 40, 60].map(n => [...trails.values()].filter(row => row.max > n).length),
      individual: [...trails].map(([id, row]) => ({ id, ticks: row.max, recovered: row.resolved, hitsAfterRecovery: row.hits })),
      details: Object.fromEntries([...perUnit].filter(([id]) => edgeWitnesses.has(id) || (trails.get(id)?.max ?? 0) >= STALL)) } : {}) };
  s.dispose();
  return result;
}

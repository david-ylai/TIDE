import { expect, it } from "vitest";
import { forwardOf, segmentDistance } from "../src/battle-core/contact-space";
import { angleDelta } from "../src/battle-core/movement-policy";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { frontageCases, frontageScenario, type FrontageCase } from "../src/idlearmy/data/frontage-scenarios";

function run(key: FrontageCase, old: boolean) {
  const input = frontageScenario(key, old);
  const session = new ScenarioBattle(input), b = session.battle;
  const blue = b.armies[0].formations;
  const owners = b.store.units.map(u => [u.armyId, u.formationId, u.leader] as const);
  const rowOf = (id: number) => {
    const u = b.store.require(id), group = b.squads[u.squad], slots = group.deploymentSlots ?? group.slots ?? [];
    const slot = slots[u.slotIndex ?? -1];
    return slot ? [...new Set(slots.map(p => Math.abs(p.y)))].sort((a, c) => a - c).indexOf(Math.abs(slot.y)) + 1 : 0;
  };
  const previous = b.store.units.map(u => ({ x: u.x, y: u.y, heading: u.heading, dx: 0, dy: 0, turn: 0, slot: "" }));
  const stats = blue.map(() => ({
    hits: 0, starts: 0, firstHit: 0, frontAlive: 0, flankHits: 0, inContact: new Set<number>(),
    wait: {} as Record<string, number>, wing: new Set<number>(), trajectory: [] as number[][],
    wholeWingTicks: 0, maxMarchWidth: 0, maxMarchDepth: 0, firstFlankHit: 0,
  }));
  const maxEngaged = [0, 0, 0, 0, 0], actualRankPeak = [0, 0, 0, 0, 0], rowHits = [0, 0, 0, 0, 0];
  const deaths = new Map<string, number>(), fills = new Map<string, { loss: number; assigned: number; arrived?: number }>();
  let firstContact = 0, swept = 0, overlaps = 0, crossed = 0, reached = 0, multiRankTicks = 0, physicalMultiRankTicks = 0, activeWidth = 0;
  const jitter = { turns: 0, reversals: 0, intended: 0, residual: 0, travel: 0, assigned: 0, changed: 0, samples: 0 };
  let orders = new Map((b.describeContactLine() ?? []).map(o => [o.id, o]));
  b.events.subscribe(e => {
    const next = e.targetId === null ? undefined : b.store.get(e.targetId);
    if (e.type === "death" && next?.team === 0) deaths.set(`${next.squad}:${next.slotIndex}`, e.tick);
    const u = e.sourceId === null ? undefined : b.store.get(e.sourceId);
    if (!u || u.team !== 0) return;
    const i = blue.findIndex(f => f.progress.id === u.formationId), reg = stats[i];
    if (e.type === "attackStarted") { reg.inContact.add(u.id); reg.starts++; }
    if (e.type !== "attackHit" || !next || e.amount <= 0) return;
    if (!firstContact) firstContact = e.tick;
    const r = rowOf(u.id);
    if (r >= 1 && r <= 5) rowHits[r - 1]++;
    reg.hits++;
    if (!reg.firstHit) { reg.firstHit = e.tick; reg.frontAlive = blue[0].units.filter(v => v.hp > 0).length; }
    if (Math.abs(u.x - 480) > 32) { reg.flankHits++; reg.firstFlankHit ||= e.tick; }
    if (u.kind !== "spearman" || !u.attackSupportForward) return;
    const dir = u.attackSupportForward;
    if (blue[0].units.some(v => v.hp > 0 && v.squad !== u.squad && forwardOf(u, v, dir) && forwardOf(v, next, dir) &&
      segmentDistance(u, next, v) < v.stats.radius)) {
      expect(Math.hypot(u.x - next.x, u.y - next.y)).toBeLessThanOrEqual(b.terrain.attackRange(u) + next.stats.radius);
      expect(b.terrain.canAttack(u, next, false)).toBe(true);
      crossed++;
    }
  });
  session.applyCurrentCommands();
  while (b.tick < 420 && b.acceptsCommands) {
    session.advance();
    orders = new Map((b.describeContactLine() ?? []).map(o => [o.id, o]));
    const byRow = [0, 0, 0, 0, 0];
    const physicalRows = [0, 0, 0, 0, 0], frontAttacking: number[] = [];
    const edge = Math.min(...blue[0].units.filter(u => u.hp > 0).map(u => u.y));
    const assignments = new Set<string>();
    for (const u of b.store.units) {
      if (u.hp <= 0) continue;
      const prev = previous[u.id];
      if (!b.terrain.canMove(prev, u, u.stats.radius)) swept++;
      const order = orders.get(u.id);
      if (order && (order.role === "rank" || order.role === "fill")) {
        const slot = `${order.lineSquad}:${order.slot}`;
        if (assignments.has(slot)) overlaps++;
        assignments.add(slot);
      }
      if (u.team === 0) {
        const reg = stats[blue.findIndex(f => f.progress.id === u.formationId)];
        if (order?.wing) reg.wing.add(order.wing);
        if (order?.reason || order?.role === "reserve" || order?.role === "screenedReserve") {
          const reason = order.reason ?? order.role;
          reg.wait[reason] = (reg.wait[reason] ?? 0) + 1;
        }
        const row = rowOf(u.id), active = b.store.get(u.attackTarget);
        if (u.attackAt >= 0 && active && active.hp > 0 && b.terrain.canAttack(u, active, false) &&
            Math.hypot(u.x - active.x, u.y - active.y) <= b.terrain.attackRange(u) + active.stats.radius && row >= 1 && row <= 5) {
          byRow[row - 1]++;
          if (u.formationId === blue[0].progress.id) {
            frontAttacking.push(u.x);
            const physical = Math.floor((u.y - edge + u.stats.radius) / (u.stats.radius * 2 + .55));
            if (physical >= 0 && physical < physicalRows.length) physicalRows[physical]++;
          }
        }
        if (order?.role === "fill" && order.row === 1) {
          const slot = `${order.lineSquad}:${order.slot}`, loss = deaths.get(slot);
          if (loss !== undefined) {
            const k = `${slot}:${u.id}`, f = fills.get(k) ?? { loss, assigned: b.tick };
            if (Math.hypot(u.x - order.point.x, u.y - order.point.y) < u.stats.radius * 1.5) f.arrived ??= b.tick;
            fills.set(k, f);
          }
        }
        const dx = u.x - prev.x, dy = u.y - prev.y, da = angleDelta(u.heading, prev.heading);
        const slot = order && !order.reason ? `${order.lineSquad}:${order.slot}:${order.role}:${order.phase}` : "";
        if (firstContact && b.tick >= firstContact && b.tick <= firstContact + 150 && row >= 4) {
          jitter.samples++;
          jitter.travel += Math.hypot(dx, dy);
          jitter.intended += Math.hypot(u.intendedTravel?.x ?? 0, u.intendedTravel?.y ?? 0);
          jitter.residual += Math.hypot(dx - (u.intendedTravel?.x ?? 0), dy - (u.intendedTravel?.y ?? 0));
          if (Math.abs(da) > .07 && da * prev.turn < -.005) jitter.turns++;
          if (dx * prev.dx + dy * prev.dy < -.08) jitter.reversals++;
          if (slot && slot !== prev.slot) { jitter.assigned++; if (prev.slot) jitter.changed++; }
        }
        Object.assign(prev, { dx, dy, turn: Math.abs(da) > .07 ? da : prev.turn, slot });
      }
      Object.assign(prev, { x: u.x, y: u.y, heading: u.heading });
    }
    byRow.forEach((size, i) => maxEngaged[i] = Math.max(maxEngaged[i], size));
    physicalRows.forEach((size, i) => actualRankPeak[i] = Math.max(actualRankPeak[i], size));
    if (byRow[1] && byRow[2]) multiRankTicks++;
    if (physicalRows[1] && physicalRows[2]) physicalMultiRankTicks++;
    if (frontAttacking.length > 1) activeWidth = Math.max(activeWidth, Math.max(...frontAttacking) - Math.min(...frontAttacking));
    blue.forEach((f, i) => {
      const units = f.units.filter(u => u.hp > 0);
      if (!units.length) return;
      const center = units.reduce((p, u) => [p[0] + u.x / units.length, p[1] + u.y / units.length], [0, 0]);
      const width = Math.max(...units.map(u => u.x)) - Math.min(...units.map(u => u.x));
      const depth = Math.max(...units.map(u => u.y)) - Math.min(...units.map(u => u.y));
      const assigned = units.map(u => orders.get(u.id)?.wing);
      if (assigned[0] && assigned.every(wing => wing === assigned[0])) {
        stats[i].wholeWingTicks++;
        stats[i].maxMarchWidth = Math.max(stats[i].maxMarchWidth, width);
        stats[i].maxMarchDepth = Math.max(stats[i].maxMarchDepth, depth);
      }
      if (b.tick % 15 === 0)
        stats[i].trajectory.push([b.tick, ...center, width, depth, units.length].map(x => +x.toFixed(2)));
      if (i === 1 && center[0] > 515) reached = Math.max(reached, units.filter(u => u.x > 495).length);
    });
  }
  expect(swept).toBe(0);
  expect(overlaps).toBe(0);
  expect(b.store.units.map(u => [u.armyId, u.formationId, u.leader])).toEqual(owners);
  return { key, old, firstContact, maxEngaged, actualRankPeak, rowHits, multiRankTicks, physicalMultiRankTicks, activeWidth,
    jitter, crossed, reached, casualties: b.store.dead,
    fills: [...fills.values()].filter(f => f.arrived !== undefined),
    stats: stats.map((s, i) => ({ ...s, inContact: s.inContact.size, ratio: +(s.inContact.size / blue[i].units.length).toFixed(3),
      wing: [...s.wing], trajectory: s.trajectory.filter((_, j) => j % 2 === 0) })) };
}

it.each(frontageCases)("same-input v2/v3 frontline observation %s", key => {
  const old = run(key, true);
  const next = run(key, false);
  console.info("V42V3", JSON.stringify({ old, next }));
  expect(next.stats[0].hits).toBeGreaterThan(0);
  if (key === "A") {
    expect(next.maxEngaged[1]).toBeGreaterThan(0);
    expect(next.maxEngaged[2]).toBeGreaterThan(0);
    expect(next.stats[0].ratio).toBeGreaterThan(old.stats[0].ratio);
    expect(next.jitter.turns).toBeLessThan(old.jitter.turns);
  }
  if (key === "B") {
    expect(next.multiRankTicks).toBeGreaterThan(0);
    expect(next.physicalMultiRankTicks).toBeGreaterThan(0);
    expect(next.maxEngaged[2]).toBeGreaterThanOrEqual(old.maxEngaged[2]);
  }
  if (key === "C" || key === "D" || key === "H") {
    const [, rear, third] = next.stats;
    expect(rear.wing).toHaveLength(1);
    expect(rear.wholeWingTicks).toBeGreaterThan(15);
    expect(rear.maxMarchWidth).toBeLessThan(82);
    expect(rear.maxMarchDepth).toBeLessThan(87);
    expect(next.reached).toBeGreaterThanOrEqual(17);
    expect(rear.firstFlankHit).toBeGreaterThan(0);
    expect(rear.frontAlive).toBeGreaterThan(10);
    if (key === "D") {
      expect(next.stats[0].wing).toHaveLength(0);
      expect(third.wing).toEqual([-rear.wing[0]]);
      expect(third.wholeWingTicks).toBeGreaterThan(15);
      expect(third.firstFlankHit).toBeGreaterThan(0);
    }
    if (key === "H") expect(rear.wing).toEqual([1]);
  }
  if (key === "E") {
    expect(next.crossed).toBeGreaterThan(0);
    expect(next.stats[1].firstHit).toBeLessThan(old.stats[1].firstHit);
  }
  if (key === "F") {
    expect(next.stats[1].wing).toHaveLength(0);
    expect(next.stats[1].wait["no-lane"]).toBeGreaterThan(100);
    expect(next.jitter.turns).toBeLessThan(old.jitter.turns);
    expect(next.jitter.reversals).toBeLessThanOrEqual(old.jitter.reversals);
    expect(next.jitter.residual).toBeLessThanOrEqual(old.jitter.residual);
  }
  if (key === "G") expect(next.fills.some(fill => fill.arrived! > fill.loss)).toBe(true);
});

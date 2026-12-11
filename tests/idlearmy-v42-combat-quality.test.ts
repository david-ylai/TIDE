import { expect, it } from "vitest";
import { forwardOf, segmentDistance } from "../src/battle-core/contact-space";
import type { Point } from "../src/battle-core/domain";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { qualityScenario } from "../src/idlearmy/data/combat-quality-scenarios";
import { frontlineScenario } from "../src/idlearmy/data/frontline-scenarios";

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const rounded = (n: number) => +n.toFixed(2);
const evidence = (name: string, data: object) => console.info(`V42Q_${name} ${JSON.stringify(data)}`);

function observe(input: ReturnType<typeof qualityScenario>, ticks = 350) {
  const session = new ScenarioBattle(input);
  const battle = session.battle;
  const store = battle.store;
  const previous = new Map<number, { point: Point; identity: string; direction?: Point }>();
  const attackers = new Set<number>(), waiting = new Set<number>(), legal = new Set<number>();
  const support = new Set<number>();
  const hitPerFormation: Record<string, number> = {}, hitsByRow: Record<number, number> = {};
  const crossings: { tick: number; pike: number; guard: number; target: number; gap: number; reach: number; start: Point; from: Point; to: Point }[] = [];
  const damageAt = new Map<string, number>();
  const owners = new Map(store.units.map(u => [u.id, [u.armyId, u.formationId, u.leader]]));
  const recruits = new Map<string, { id: number; loss: number; assigned: number; arrival?: number }>();
  const deadSlots = new Map<string, number>();
  const starts = new Map<number, number>();
  const spawn = new Map(store.units.map(u => [u.id, { x: u.x, y: u.y }]));
  let firstHit = 0, settledDistance = 0, reversals = 0, slotsChanged = 0, stableSamples = 0;
  let width = 0, offTerrain = 0, guardedReserve = 0, serialSameSlot = 0, rearMadeProgress = 0, allPikeHits = 0;
  let reserveOutOfRange = 0, concurrentFrontSamples = 0, supportDamage = 0;
  const trace: object[] = [];
  const unsubscribe = battle.events.subscribe(e => {
    const source = e.sourceId === null ? undefined : store.get(e.sourceId);
    const target = e.targetId === null ? undefined : store.get(e.targetId);
    if (e.type === "death" && target?.team === 0) deadSlots.set(`${target.squad}:${target.slotIndex}`, e.tick);
    if (e.type === "attackStarted" && source?.team === 0) {
      const row = previous.get(source.id)?.identity.split(":")[3];
      starts.set(e.attackId, Number(row) || 0);
      attackers.add(source.id);
    }
    const damageKey = `${e.tick}:${e.sourceId}:${e.targetId}`;
    if (e.type === "damage" && source?.team === 0 && source.kind === "spearman") damageAt.set(damageKey, e.amount);
    if (e.type !== "attackHit" || !source || !target || source.team !== 0) return;
    firstHit ||= e.tick;
    const formation = source.formationId!;
    hitPerFormation[formation] = (hitPerFormation[formation] ?? 0) + 1;
    const row = starts.get(e.attackId ?? -1) ?? 0;
    hitsByRow[row] = (hitsByRow[row] ?? 0) + 1;
    if (source.kind !== "spearman") return;
    const gap = distance(source, target);
    const reach = battle.terrain.attackRange(source) + target.stats.radius;
    allPikeHits++;
    // The support strike must physically span the corresponding live front regiment.
    const forward = source.attackSupportForward;
    if (!forward) return;
    expect(gap).toBeLessThanOrEqual(reach + 1e-8);
    expect(battle.terrain.canAttack(source, target, false)).toBe(true);
    expect(forwardOf(source, target, forward)).toBe(true);
    const guard = store.units.find(u => !u.team && u.hp > 0 && u.kind === "infantry" && u.squad !== source.squad &&
      forwardOf(source, u, forward) && forwardOf(u, target, forward) && segmentDistance(source, target, u) < u.stats.radius);
    if (guard) {
      expect(damageAt.get(damageKey)).toBeCloseTo(e.amount);
      expect(e.amount).toBeGreaterThan(0);
      supportDamage++;
      crossings.push({ tick: e.tick, pike: source.id, guard: guard.id, target: target.id, gap: rounded(gap),
        reach: rounded(reach), start: spawn.get(source.id)!, from: { x: rounded(source.x), y: rounded(source.y) },
        to: { x: rounded(target.x), y: rounded(target.y) } });
    }
  });
  session.applyCurrentCommands();
  for (let n = 0; n < ticks && battle.acceptsCommands; n++) {
    const before = store.units.map(u => ({ x: u.x, y: u.y }));
    session.advance();
    const line = battle.describeContactLine() ?? [];
    const orders = new Map(line.map(o => [o.id, o]));
    const slots = line.filter(o => o.role === "fill" || o.role === "rank" || o.role === "pike")
      .map(o => `${o.lineSquad}:${o.role === "pike" ? "pike:" : ""}${o.slot}`);
    serialSameSlot += slots.length - new Set(slots).size;
    const settled = firstHit > 0 && battle.tick >= firstHit + 25 && battle.tick <= firstHit + 125;
    const flank = [];
    const activeFronts = new Set<number>();
    for (const u of store.units) {
      if (u.hp <= 0) continue;
      if (!battle.terrain.canMove(before[u.id], u, u.stats.radius)) offTerrain++;
      if (u.team !== 0) continue;
      const order = orders.get(u.id);
      if (!order) { previous.delete(u.id); continue; }
      const point = { x: u.x, y: u.y };
      const identity = `${order.lineSquad}:${order.role}:${order.slot}:${order.row}`;
      const old = previous.get(u.id);
      const same = old?.identity === identity && distance(old.point, order.point) < u.stats.radius * 0.35;
      const d = u.intendedTravel;
      const direction = d && Math.hypot(d.x, d.y) >= 0.1 ? d : undefined;
      if (settled && old) {
        stableSamples++;
        if (!same) slotsChanged++;
        if (same && direction) {
          settledDistance += Math.hypot(direction.x, direction.y);
          if (old.direction && direction.x * old.direction.x + direction.y * old.direction.y < -0.04) reversals++;
        }
      }
      previous.set(u.id, { point: order.point, identity, direction: direction ?? (same ? old.direction : undefined) });
      if (order.row <= 3 && u.kind === "infantry") flank.push(u.x);
      const targetInReach = battle.index.nearby(u.x, u.y, battle.terrain.attackRange(u), 1).some(e =>
        e.hp > 0 && distance(u, e) <= battle.terrain.attackRange(u) + e.stats.radius &&
        (!order.forward || forwardOf(u, e, order.forward)) && battle.terrain.canAttack(u, e, false));
      if (targetInReach) {
        legal.add(u.id);
        if (u.kind === "infantry") activeFronts.add(u.squad);
      } else if (order.role === "screenedReserve") reserveOutOfRange++;
      if (order.role === "pike") support.add(u.id);
      if (order.role === "screenedReserve" && !direction) guardedReserve++;
      const key = `${order.lineSquad}:${order.slot}`, loss = deadSlots.get(key);
      if (order.role === "fill" && loss !== undefined && order.row === 1) {
        const record = recruits.get(key) ?? { id: u.id, loss, assigned: battle.tick };
        if (u.id === record.id && distance(u, order.point) <= u.stats.radius * 1.5) record.arrival ??= battle.tick;
        recruits.set(key, record);
      }
      if (!direction && u.attackAt < 0 && u.target < 0) waiting.add(u.id);
      if (order.row >= 4 && distance(u, spawn.get(u.id)!) > 10) rearMadeProgress++;
      if (n % 35 === 0 && (order.role === "pike" || order.role === "fill")) {
        trace.push({ tick: battle.tick, id: u.id, formation: u.formationId, position: [rounded(point.x), rounded(point.y)],
          hp: rounded(u.hp), slot: [rounded(order.point.x), rounded(order.point.y)], role: order.role, target: u.target });
      }
    }
    if (activeFronts.size > 1) concurrentFrontSamples++;
    if (settled && flank.length > 1) width = Math.max(width, Math.max(...flank) - Math.min(...flank));
  }
  unsubscribe();
  expect(serialSameSlot).toBe(0);
  expect(offTerrain).toBe(0);
  for (const u of store.units) expect([u.armyId, u.formationId, u.leader]).toEqual(owners.get(u.id));
  return { firstHit, settledDistance: rounded(settledDistance), reversals, slotsChanged, stableSamples, width: rounded(width),
    attackers: attackers.size, legal: legal.size, waiting: waiting.size, hitPerFormation, hitsByRow, support: [...support],
    crossings: crossings.slice(0, 8), crossingCount: crossings.length, allPikeHits, supportDamage,
    guardedReserve, reserveOutOfRange, concurrentFrontSamples, rearMadeProgress, recruits: [...recruits.values()],
    deaths: battle.store.dead, trace: trace.slice(0, 10) };
}

it("A: holds effective positions instead of repeatedly changing line assignments", () => {
  const previous = observe(frontlineScenario("frontline"));
  const current = observe(qualityScenario("qualityLine"));
  evidence("stability", { previous, current });
  expect(current.attackers).toBeGreaterThan(0);
  expect(current.waiting).toBeGreaterThan(0);
  expect(current.stableSamples).toBeGreaterThan(100);
  expect(current.settledDistance).toBeLessThan(previous.settledDistance);
  expect(current.reversals).toBeLessThan(previous.reversals);
  expect(current.slotsChanged).toBeLessThan(previous.slotsChanged);
});

it("B: uses legal short-weapon positions in open ground and at formation-width obstacles", () => {
  const open = observe(qualityScenario("qualityOpen"));
  const lane = observe(qualityScenario("qualityLane"));
  evidence("frontage", { open, lane });
  for (const result of [open, lane]) {
    expect(result.hitPerFormation["line-0"]).toBeGreaterThan(0);
    expect(result.waiting).toBeGreaterThan(0);
  }
  expect(open.width).toBeGreaterThan(lane.width);
  expect(lane.width).toBeLessThan(76);
});

it("C: rear pikes move into legal positions and land real hits across an allied regiment", () => {
  const input = qualityScenario("qualityPikes");
  const old = observe({ ...input, configurationVersion: "prototype-v42-frontline-v1", rulesVersion: "v4-frontline-v1" });
  const mixed = observe(input);
  evidence("pikes", { old, mixed });
  expect(mixed.crossingCount).toBeGreaterThan(0);
  expect(mixed.supportDamage).toBe(mixed.crossingCount);
  expect(mixed.crossings.some(hit => distance(hit.from, hit.start) > 10)).toBe(true);
});

it("D: pikes wait behind a deep frontline instead of reaching through its full depth", () => {
  const deep = observe(qualityScenario("qualityDeep"), 200);
  evidence("deep", deep);
  expect(deep.guardedReserve).toBeGreaterThan(0);
  expect(deep.reserveOutOfRange).toBeGreaterThan(0);
  expect(deep.allPikeHits).toBe(0);
  expect(deep.crossingCount).toBe(0);
});

it("E: real casualties free slots for a single replacement without moving the full army", () => {
  const before = observe(frontlineScenario("frontlineLoss"), 460);
  const after = observe(qualityScenario("qualityLoss"), 460);
  evidence("replacements", { before, after });
  expect(after.recruits.some(r => r.arrival !== undefined && r.arrival >= r.loss)).toBe(true);
  expect(after.slotsChanged).toBeLessThan(before.slotsChanged);
});

it("F: multiple infantry fronts and the pike regiment actually contribute", () => {
  const result = observe(qualityScenario("qualityMulti"));
  evidence("multiple", result);
  for (const id of ["line-0", "line-1", "line-2"]) expect(result.hitPerFormation[id]).toBeGreaterThan(0);
  expect(result.concurrentFrontSamples).toBeGreaterThan(0);
  expect(result.crossingCount).toBeGreaterThan(0);
});

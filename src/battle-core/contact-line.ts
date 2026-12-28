import type { MovementMark } from "./observation";
import type { Point, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SpatialIndex } from "./spatial-index";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import { pikePocket } from "./line-pike-support";
import { bodyPathClear } from "./contact-space";
import { ContactManeuvers, type ContactFront } from "./contact-maneuvers";

interface RankSlot { id: number; side: number; row: number }
interface Line extends ContactFront {
  coordinated: boolean;
  slots: RankSlot[];
}
export interface LineOrder {
  readonly point: Point;
  readonly lineSquad: number;
  readonly row: number;
  readonly role: "rank" | "fill" | "outer" | "reserve" | "extension" | "pike" | "screenedReserve";
  readonly slot?: number;
  readonly forward?: Point;
  readonly guard?: number;
  readonly reason?: "no-window" | "blocked" | "no-lane";
  readonly wing?: number;
  readonly phase?: number;
  readonly stage?: "march" | "prepare" | "engage" | "breakthrough";
  readonly pressure?: boolean;
  readonly planningAxis?: Point;
  readonly reservation?: Point;
  readonly reengaging?: boolean;
  readonly idleSeconds?: number;
  readonly approachTarget?: number;
  readonly maneuver?: "gap" | "flank";
}

export interface ContactPlanner {
  readonly firstMountedOpponent?: Map<number, number>;
  inspectFront?(): import("./soldier-ai/soldier-ai").FrontRecord[];
  inspectManeuvers?(): import("./soldier-ai/soldier-ai").ManeuverRecord[];
  protectedFront?(id:number):boolean;
  readonly stable: boolean;
  readonly activeFronts: boolean;
  get(id: number): LineOrder | undefined;
  inspect(): (LineOrder & { id: number })[];
  shouldMove(unit: Soldier, order: LineOrder): boolean;
  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, index: SpatialIndex, transit?: ReadonlySet<number>, time?: number, lethal?:ReadonlySet<number>, mark?:MovementMark): void;
}

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const melee = (p: SquadPosition) => p.squad.regimentId &&
  (p.squad.kind === "infantry" || p.squad.kind === "spearman") &&
  p.living.some(u => u.stats.speed > 0 && !u.garrison);
const worldPoint = (l: Line, side: number, depth: number) => ({
  x: l.side.x * side + l.forward.x * depth,
  y: l.side.y * side + l.forward.y * depth,
});

/** Contact orders never change ownership, canonical slots, positions or weapon reach. */
export class ContactLine {
  private readonly orders = new Map<number, LineOrder>();
  private readonly replacements = new Map<string, number>();
  private readonly axes = new Map<number, { enemy: number; forward: Point; center: number; depth: number; reconsider: number }>();
  private readonly paired = new Map<number, number>();
  private readonly settling = new Map<number, { stopped: boolean; order: LineOrder }>();
  private readonly maneuvers?: ContactManeuvers;
  constructor(private readonly contactDistance: number, readonly stable = false, readonly activeFronts = false) {
    if (activeFronts) this.maneuvers = new ContactManeuvers();
  }

  get(id: number): LineOrder | undefined { return this.orders.get(id); }

  inspect() {
    return [...this.orders].map(([id, order]) => ({ id, ...order, point: { ...order.point },
      ...(order.forward ? { forward: { ...order.forward } } : {}) }));
  }

  shouldMove(unit: Soldier, order: LineOrder): boolean {
    const d = distance(unit, order.point);
    if (order.reason) return false;
    if (!this.stable) return d > unit.stats.radius * 0.6;
    const old = this.settling.get(unit.id);
    const same = old && sameAssignment(old.order, order) && distance(old.order.point, order.point) < unit.stats.radius;
    const stopped = d <= unit.stats.radius * (same && old.stopped ? 1.8 : 0.75);
    if (!same) unit.avoidance = unit.stuck = undefined;
    this.settling.set(unit.id, { stopped, order });
    return !stopped;
  }

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, index: SpatialIndex, transit?: ReadonlySet<number>, time = 0): void {
    const previousOrders = this.stable ? new Map(this.orders) : undefined;
    this.orders.clear();
    const retained = new Map<string, number>();
    if (terrain.highland) return;
    const groups = positions.filter(p => melee(p) && !transit?.has(p.squad.id));
    const byId = new Map(positions.map(p => [p.squad.id, p]));
    const lines: Line[] = [];
    const claimed = new Set<number>(), reservedGroups = new Set<number>();
    for (const p of groups) {
      const command = commands.get(p.squad.regimentId!);
      const previous = this.axes.get(p.squad.id);
      const oldEnemy = previous && this.stable && time < previous.reconsider ? byId.get(previous.enemy) : undefined;
      const maneuver = this.maneuvers?.station(p.squad.id);
      const stationed = maneuver && maneuver.step >= maneuver.waypoints.length ? maneuver : undefined;
      const enemy = (stationed && byId.get(stationed.front.enemy.squad.id)) || oldEnemy || byId.get(command?.targetSquad ?? -1);
      if (!enemy || !command) continue;
      const fromWing = stationed && enemy.squad.id === stationed.front.enemy.squad.id;
      const dx = fromWing ? enemy.x - p.x : Math.sin(command.heading),
        dy = fromWing ? enemy.y - p.y : -Math.cos(command.heading);
      const held = previous?.enemy === enemy.squad.id ? previous : undefined;
      const forward = held ? held.forward :
        Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy || 1) };
      const side = { x: -forward.y, y: forward.x };
      const normal = p.squad.slots ?? p.squad.deploymentSlots;
      if (!normal?.length) continue;
      const ranks = [...new Set(normal.map(s => Math.abs(s.y)))].sort((a, b) => a - b);
      const radius = Math.max(...p.living.map(u => u.stats.radius));
      const pitch = ranks[1] ?? radius * 2;
      const halfWidth = Math.max(...normal.map(s => Math.abs(s.x))) + radius;
      // Don't move neighboring lines into one another as individual targets
      // walk across their frontage. Rebase only once this contact is over.
      const center = held?.center ?? dot(fromWing ? p : p.squad, side);
      const ahead = Math.max(...p.living.map(u => dot(u, forward)));
      let front: Soldier | undefined;
      for (const candidate of enemy.living) {
        if (Math.abs(dot(candidate, side) - center) > halfWidth + pitch ||
            dot(candidate, forward) < ahead - pitch ||
            (front && dot(candidate, forward) >= dot(front, forward))) continue;
        const near = p.living.find(u => distance(u, candidate) <= this.contactDistance + (this.stable && held ? pitch * 0.5 : 0) &&
          terrain.canAttack(u, candidate, false));
        if (near) front = candidate;
      }
      if (!front) continue;
      // Largest allied/enemy discs can both stand here. Additional ranks do not
      // get extra reach; a pike can sometimes hit over the nearest ranks.
      const desired = dot(front, forward) - radius - front.stats.radius - 2;
      const stableDepth = this.stable && held && (time < held.reconsider || Math.abs(desired - held.depth) < radius * 1.3);
      const depth = stableDepth && held && (!this.activeFronts || Math.abs(held.center - center) < radius) ? held.depth : desired;
      const reconsider = !held || time >= held.reconsider ? time + 0.4 : held.reconsider;
      this.axes.set(p.squad.id, { enemy: enemy.squad.id, forward, center, depth, reconsider });
      lines.push({ unitGroup: p, enemy, forward, side, depth, center, pitch, halfWidth,
        coordinated: p.living.some(u => u.leader),
        slots: normal.map((s, id) => ({ id, side: s.x, row: ranks.indexOf(Math.abs(s.y)) + 1 })),
      });
    }
    for (const id of this.axes.keys()) if (!lines.some(l => l.unitGroup.squad.id === id)) this.axes.delete(id);
    for (const [id, partner] of this.paired)
      if (!this.axes.has(id) || !byId.has(partner)) this.paired.delete(id);
    // A leading formation assigns its back-up before a trailing formation plans
    // another line in the same lane. Adjacent front formations remain independent.
    lines.sort((a, b) => {
      const pa = a.unitGroup.squad, pb = b.unitGroup.squad;
      return pa.team - pb.team || (pa.y - pb.y) * (pa.team === 0 ? 1 : -1) || pa.id - pb.id;
    });
    if (this.stable) this.planPikes(lines, groups, terrain, index, previousOrders!, claimed, reservedGroups);
    const maneuvers = this.maneuvers?.update(lines, groups, terrain, reservedGroups, byId);
    for (const id of maneuvers?.keys() ?? []) reservedGroups.add(id);
    const reservedReplacement = this.stable
      ? new Map([...this.replacements].map(([key, id]) => [id, key])) : undefined;
    for (const l of lines) {
      const { unitGroup: p, pitch } = l;
      const squadId = p.squad.id;
      if (reservedGroups.has(squadId)) continue;
      const partner = this.paired.get(squadId);
      const help = l.coordinated && !this.activeFronts ? groups.filter(q => {
        const lag = dot(p, l.forward) - dot(q, l.forward);
        const paired = q.squad.id === partner;
        return q.squad.id !== squadId && q.squad.team === p.squad.team && q.squad.kind === p.squad.kind &&
          !reservedGroups.has(q.squad.id) && !q.living.some(u => this.orders.has(u.id)) &&
          (paired ? lag >= pitch * 0.5 : lag >= pitch * 1.5) && lag <= pitch * 9 &&
          Math.abs(dot(q, l.side) - l.center) <= l.halfWidth && q.living.some(u => u.leader);
      }).sort((a, b) => Number(b.squad.id === partner) - Number(a.squad.id === partner) ||
        dot(b, l.forward) - dot(a, l.forward) || a.squad.id - b.squad.id) : [];
      const backup = help.shift();
      if (backup) {
        this.paired.set(squadId, backup.squad.id);
        reservedGroups.add(backup.squad.id);
      } else this.paired.delete(squadId);
      const waiting = this.activeFronts ? [...maneuvers ?? []].flatMap(([id, move]) =>
        !move.plan && move.front === l ? byId.get(id)?.living ?? [] : []) : [...(backup?.living ?? [])];
      const ranks = new Map(p.living.map(u => [u.slotIndex, u]));
      const spots: { point: Point; radius: number }[] = [];
      const plan = (u: Soldier, s: RankSlot, role: LineOrder["role"], lateral = s.side): boolean => {
        if (u.stats.speed === 0) return false;
        if (this.activeFronts) {
          const context = { lineSquad: squadId, row: s.row, role, slot: s.id } as const;
          const old = previousOrders?.get(u.id);
          const point = this.activeSlot(l, u, s, role, lateral, terrain, index, spots, old);
          if (!point && role === "fill") return false;
          this.orders.set(u.id, point
            ? { ...context, point }
            : { ...context, role: role === "outer" ? "outer" : "reserve", point: { x: u.x, y: u.y },
              reason: role === "outer" ? "blocked" : "no-window" });
          if (point) spots.push({ point, radius: u.stats.radius });
          claimed.add(u.id);
          return true;
        }
        let point = worldPoint(l, l.center + lateral, l.depth - (s.row - 1) * pitch);
        if (!terrain.canMove(u, point, u.stats.radius)) {
          if (role === "fill" || role === "extension") return false;
          const fallback = worldPoint(l, l.center + s.side, l.depth - (s.row - 1) * pitch);
          point = terrain.canMove(u, fallback, u.stats.radius) ? fallback : { x: u.x, y: u.y };
        }
        const order = { point, lineSquad: squadId, row: s.row, role, slot: s.id };
        const old = previousOrders?.get(u.id);
        if (old && sameAssignment(old, order) && distance(old.point, point) < u.stats.radius * 1.25 &&
            terrain.canMove(u, old.point, u.stats.radius)) order.point = old.point;
        this.orders.set(u.id, order);
        claimed.add(u.id);
        return true;
      };
      for (const s of l.slots.filter(s => s.row <= 3)) {
        const occupant = ranks.get(s.id);
        if (occupant && !claimed.has(occupant.id)) {
          // Short weapons use the shoulders when the front has room; walls
          // naturally retain the normal third rank. Pikes keep their depth.
          const sign = Math.sign(s.side);
          const fan = this.stable && l.coordinated && s.row === 3 && sign !== 0 &&
            Math.abs(s.side) > l.halfWidth * 0.55 && occupant.stats.range < pitch * 1.6;
          plan(occupant, s, "rank", fan ? s.side + sign * pitch * 0.65 : s.side);
          continue;
        }
        const key = `${squadId}:${s.id}`;
        const old = this.replacements.get(key);
        const goal = worldPoint(l, l.center + s.side, l.depth - (s.row - 1) * pitch);
        // Try a local rear rank first, then the paired same-kind reserve.
        // A body already fighting or a target beyond these bounds is not dragged away.
        const candidates = [...p.living, ...waiting].filter(u => {
          const other = u.squad !== squadId;
          const currentRow = l.slots[u.slotIndex ?? -1]?.row ?? 0;
          return !claimed.has(u.id) && u.stats.speed > 0 && (u.attackAt < 0 || u.id === old) &&
            (!reservedReplacement?.has(u.id) || reservedReplacement.get(u.id) === key) &&
          (other || currentRow > s.row) && !u.leader &&
            distance(u, goal) <= pitch * (other ? 9 : l.coordinated ? 4 : 2.25);
        }).sort((a, b) => Number(b.id === old) - Number(a.id === old) ||
          Number(a.squad !== squadId) - Number(b.squad !== squadId) ||
          distance(a, goal) - distance(b, goal) || a.id - b.id);
        for (const u of candidates) {
          const occupied = this.activeFronts ? false : blocksReplacement(u, goal, index);
          if (!occupied && plan(u, s, "fill")) { retained.set(key, u.id); break; }
        }
      }
      for (const u of p.living) {
        if (claimed.has(u.id)) continue;
        const s = l.slots[u.slotIndex ?? -1];
        if (!s || s.row <= 3) continue;
        const sign = s.side === 0 ? (u.id % 2 ? -1 : 1) : Math.sign(s.side);
        // Rear ranks can fan only a small distance and never walk past the front.
        plan(u, s, "outer", s.side + sign * pitch * (l.coordinated ? 0.65 : 0.15));
      }
      for (const u of this.activeFronts ? [] : waiting) {
        if (claimed.has(u.id)) continue;
        const row = 1 + Math.max(...l.slots.map(s => s.row)) + Math.round(Math.abs(u.slotY) / pitch);
        plan(u, { id: u.slotIndex ?? -1, row, side: u.slotX }, "reserve");
      }
      const spare = help[0];
      if (spare && !reservedGroups.has(spare.squad.id)) {
        const spread = l.halfWidth + Math.max(...spare.living.map(u => Math.abs(u.slotX) + u.stats.radius)) + pitch;
        const prefer = dot(spare, l.side) < l.center ? -1 : 1;
        const canExtend = [prefer, -prefer].find(sign => spare.living.every(u => {
          const row = 1 + Math.round(Math.abs(u.slotY) / pitch);
          const goal = worldPoint(l, l.center + sign * spread + u.slotX, l.depth - row * pitch);
          return terrain.isFree(goal, u.stats.radius) && terrain.canMove(u, goal, u.stats.radius);
        }));
        if (canExtend !== undefined) {
          reservedGroups.add(spare.squad.id);
          for (const u of spare.living) {
            const row = 2 + Math.round(Math.abs(u.slotY) / pitch);
            plan(u, { id: u.slotIndex ?? -1, row, side: u.slotX }, "extension", canExtend * spread + u.slotX);
          }
        }
      }
    }
    for (const [id, entry] of maneuvers ?? []) {
      // Marching slots must not be mistaken for this formation's own contact line.
      this.axes.delete(id);
      for (const u of byId.get(id)?.living ?? []) {
        if (claimed.has(u.id)) continue;
        this.orders.set(u.id, { lineSquad: id, slot: u.slotIndex, row: 0, role: entry.plan ? "extension" : "reserve",
          point: this.maneuvers!.destination(u, entry.plan), wing: entry.plan?.side, phase: entry.plan?.step,
          reason: entry.plan ? undefined : "no-lane" });
      }
    }
    this.replacements.clear();
    for (const [key, id] of retained) this.replacements.set(key, id);
    if (this.stable) for (const id of this.settling.keys()) if (!this.orders.has(id)) this.settling.delete(id);
  }

  private activeSlot(l: Line, u: Soldier, s: RankSlot, role: LineOrder["role"], lateral: number,
    terrain: BattleTerrain, index: SpatialIndex, claimed: readonly { point: Point; radius: number }[], old?: LineOrder): Point | undefined {
    const pitch = u.kind === "spearman" ? u.stats.radius * 2 + .55 : u.stats.radius * 1.65;
    const level = l.depth - (s.row - 1) * pitch;
    const center = l.center + lateral;
    const side = s.side < 0 ? -1 : 1;
    const points: Point[] = [];
    if (old && !old.reason && old.lineSquad === l.unitGroup.squad.id && old.row === s.row &&
        old.role === role && old.slot === s.id &&
        Math.abs(dot(old.point, l.forward) - level) <= l.pitch * .8) points.push(old.point);
    if (s.row === 1 || s.row === 2 && u.kind === "infantry") {
      const shifted = s.row === 1 ? center : center + l.pitch * .44;
      const local = l.enemy.living.filter(e => Math.abs(dot(e, l.side) - shifted) <= l.pitch * 1.3 &&
        Math.abs(dot(e, l.forward) - l.depth) <= l.pitch * 3)
        .sort((a, b) => Math.abs(dot(a, l.side) - shifted) - Math.abs(dot(b, l.side) - shifted) || a.id - b.id);
      for (const e of local.slice(0, 4)) {
        const contact = dot(e, l.forward) - e.stats.radius - u.stats.radius - .35;
        points.push(worldPoint(l, shifted, contact - (s.row - 1) * pitch));
      }
    }
    points.push(worldPoint(l, center, level));
    if (s.row > 1 && s.row <= 3 && u.kind === "infantry" && Math.abs(s.side) >= l.halfWidth - l.pitch) {
      // Short weapons can shoulder into an actual window on their own side.
      points.push(worldPoint(l, l.center + side * (l.halfWidth + (s.row - 1) * l.pitch * .55), l.depth - l.pitch * .2));
      points.push(worldPoint(l, l.center + side * (l.halfWidth + (s.row - 1) * l.pitch * .55), l.depth + l.pitch * .45));
    }
    return points.find(p => terrain.canMove(u, p, u.stats.radius) &&
      !claimed.some(c => distance(c.point, p) < c.radius + u.stats.radius) &&
      (s.row === 1 && role === "rank" || (s.row <= 3 && distance(u, p) <= l.pitch * 2.4 &&
        bodyPathClear(u, p, index, true, p, false)) || bodyPathClear(u, p, index, true)) &&
      (role === "outer" || index.nearby(p.x, p.y, terrain.attackRange(u), u.team === 0 ? 1 : 0)
        .some(enemy => enemy.hp > 0 && dot(enemy, l.forward) > dot(p, l.forward) &&
          distance(p, enemy) <= terrain.attackRange(u) + enemy.stats.radius && terrain.canAttack(p, enemy, false))));
  }

  private planPikes(lines: readonly Line[], groups: readonly SquadPosition[], terrain: BattleTerrain,
    index: SpatialIndex, previous: ReadonlyMap<number, LineOrder>, claimed: Set<number>, reserved: Set<number>): void {
    for (const l of lines) {
      const { unitGroup: p, pitch, forward } = l;
      if (p.squad.kind !== "infantry") continue;
      const screen = Math.max(...p.living.map(u => dot(u, forward)));
      const rear = Math.min(...p.living.map(u => dot(u, forward)));
      const guards = p.living.filter(u => dot(u, forward) >= screen - pitch * 0.65 &&
        index.nearby(u.x, u.y, pitch * 2, u.team === 0 ? 1 : 0).some(e =>
          e.hp > 0 && terrain.canAttack(u, e, false)));
      if (!guards.length) continue;
      const engaged = groups.filter(q => q.squad.kind === "spearman" && q.squad.team === p.squad.team &&
        !reserved.has(q.squad.id) && Math.abs(dot(q, l.side) - l.center) <= l.halfWidth + pitch * 2 &&
        dot(q, forward) < screen - pitch * 0.5 && screen - dot(q, forward) <= pitch * 9)
        .sort((a, b) => distance(a, p) - distance(b, p) || a.squad.id - b.squad.id)[0];
      if (!engaged) continue;
      reserved.add(engaged.squad.id);
      const taken: Point[] = [];
      const assignedGuards = new Set<number>();
      for (const u of [...engaged.living].sort((a, b) =>
        Number(previous.get(b.id)?.role === "pike") - Number(previous.get(a.id)?.role === "pike") ||
        dot(b, forward) - dot(a, forward) || a.id - b.id)) {
        const last = previous.get(u.id);
        const closest = [...guards].sort((a, b) => Number(b.id === last?.guard) - Number(a.id === last?.guard) ||
          distance(a, u) - distance(b, u) || a.id - b.id);
        let pocket;
        for (const guard of closest) {
          if (assignedGuards.has(guard.id)) continue;
          pocket = pikePocket(u, guard, forward, index, terrain, taken);
          if (pocket) break;
        }
        const wait = worldPoint(l, l.center + u.slotX, rear - pitch - Math.abs(u.slotY));
        const point = pocket?.approach ?? pocket?.point ?? (terrain.canMove(u, wait, u.stats.radius) ? wait : { x: u.x, y: u.y });
        if (pocket) {
          taken.push(pocket.point);
          assignedGuards.add(pocket.guard.id);
        }
        this.orders.set(u.id, { point, role: pocket ? "pike" : "screenedReserve", guard: pocket?.guard.id,
          lineSquad: p.squad.id, row: pocket ? 2 : 4, slot: pocket?.guard.id, forward });
        claimed.add(u.id);
      }
    }
  }
}

function sameAssignment(a: LineOrder, b: LineOrder): boolean {
  return a.slot === b.slot && a.role === b.role && a.lineSquad === b.lineSquad;
}

function blocksReplacement(u: Soldier, goal: Point, index: SpatialIndex): boolean {
  const dx = goal.x - u.x, dy = goal.y - u.y;
  const reach = Math.hypot(dx, dy);
  return index.nearby(u.x + dx / 2, u.y + dy / 2, reach / 2 + u.stats.radius, u.team === 0 ? 1 : 0).some(v => {
    if (v.hp <= 0) return false;
    const t = Math.max(0, Math.min(1, ((v.x - u.x) * dx + (v.y - u.y) * dy) / (reach * reach || 1)));
    return distance(v, { x: u.x + dx * t, y: u.y + dy * t }) < u.stats.radius + v.stats.radius;
  });
}

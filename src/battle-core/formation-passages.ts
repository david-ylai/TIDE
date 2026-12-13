import type { Point, Rect, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";

type Axis = "x" | "y";
interface Gate {
  key: string;
  axis: Axis;
  near: number;
  far: number;
  side: number;
  width: number;
}

interface Crossing {
  gate: Gate;
  direction: 1 | -1;
  order: number[];
  files: number;
  radius: number;
  rank: number;
  parking: Point;
  granted: boolean;
  admitted: Set<number>;
  lease?: { progress: number; lastProgress: number; draining: boolean; targetSquad?: number };
}

export interface PassageInstruction {
  readonly phase: "queue" | "file" | "egress" | "evacuate";
  readonly goal: Point;
  readonly gate: string;
  readonly files: number;
}

const across = (axis: Axis): Axis => axis === "x" ? "y" : "x";
const at = (axis: Axis, depth: number, side: number): Point => axis === "x" ? { x: depth, y: side } : { x: side, y: depth };
const dimension = (axis: Axis): "width" | "height" => axis === "x" ? "width" : "height";
const separation = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const minEdge = (gate: Gate, axis: Axis) => gate.axis === axis ? gate.near : gate.side;
const maxEdge = (gate: Gate, axis: Axis) => gate.axis === axis ? gate.far : gate.side + gate.width;
const overlaps = (a: Gate, b: Gate) =>
  minEdge(a, "x") < maxEdge(b, "x") && minEdge(b, "x") < maxEdge(a, "x") &&
  minEdge(a, "y") < maxEdge(b, "y") && minEdge(b, "y") < maxEdge(a, "y");

/** Find straight rectangular throats. They are measured from obstacle edges, not marked as special terrain. */
function gatesFrom(walls: readonly Rect[]): Gate[] {
  const gates = new Map<string, Gate>();
  for (const axis of ["x", "y"] as const) {
    const cross = across(axis);
    const alongSize = dimension(axis), acrossSize = dimension(cross);
    for (const a of walls) for (const b of walls) {
      const side = a[cross] + a[acrossSize];
      const width = b[cross] - side;
      const near = Math.max(a[axis], b[axis]), far = Math.min(a[axis] + a[alongSize], b[axis] + b[alongSize]);
      if (width <= 0 || near >= far) continue;
      if (walls.some(c => c !== a && c !== b && c[cross] < side + width && c[cross] + c[acrossSize] > side &&
          c[axis] < far && c[axis] + c[alongSize] > near)) continue;
      const key = [axis, near, far, side, width].join(":");
      gates.set(key, { key, axis, near, far, side, width });
    }
  }
  return [...gates.values()];
}

/** Coordinates narrow traffic only. Units still use the ordinary store, motion and collision solver. */
export class FormationPassages {
  readonly squads = new Set<number>();
  readonly goals = new Map<number, PassageInstruction>();
  private readonly crossings = new Map<number, Crossing>();
  private readonly completed = new Map<number, { key: string; direction: number }>();
  private readonly retry = new Map<number, { key: string; until: number }>();
  private gates: Gate[] = [];
  private revision = -1;
  private rank = 0;

  constructor(private readonly terrain: BattleTerrain, private readonly approachMountedQueue = false) {}

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    index: SpatialIndex, time: number, dt: number): void {
    const terrain = this.terrain;
    const cfg = terrain.traversal!.passage!;
    if (this.revision !== terrain.navigation.revision) {
      this.revision = terrain.navigation.revision;
      this.gates = gatesFrom(terrain.definition.obstacles);
      // An unrelated test closure must not tear up a procession already in its throat.
      this.retry.clear();
      for (const [id, value] of this.crossings) {
        if (this.gates.some(gate => gate.key === value.gate.key) && this.clearFiles(value)) continue;
        if (value.lease) value.lease.draining = true;
        else this.crossings.delete(id);
      }
    }
    this.goals.clear();
    this.squads.clear();
    if (!this.gates.length && !this.crossings.size) return;
    const live = new Map(positions.map(p => [p.squad.id, p]));
    for (const id of this.crossings.keys()) if (!live.has(id)) this.crossings.delete(id);
    for (const [id, backoff] of this.retry) if (backoff.until <= time || !live.has(id)) this.retry.delete(id);
    if (cfg.reviewPermits) for (const [id, c] of this.crossings) {
      const p = live.get(id)!;
      const command = p.squad.regimentId ? commands.get(p.squad.regimentId) : undefined;
      const target = live.get(command?.targetSquad ?? -1);
      if (this.review(p, c, command, target?.squad, index, time, dt)) this.crossings.delete(id);
    }
    const draining = cfg.reviewPermits ? [...this.crossings.values()].filter(c => c.lease?.draining) : [];
    for (const p of positions) {
      if (this.crossings.has(p.squad.id) || p.living.every(u => u.stats.speed === 0 || u.garrison)) continue;
      const command = p.squad.regimentId ? commands.get(p.squad.regimentId) : undefined;
      if (!command || command.waiting) continue;
      const target = live.get(command.targetSquad ?? -1);
      const destination = target?.squad ?? command.destination;
      const radius = Math.max(...p.living.map(u => u.stats.radius));
      let selected: Crossing | undefined;
      let nearest = Infinity;
      let wideCost = Infinity;
      for (const gate of this.gates) {
        if (this.retry.get(p.squad.id)?.key === gate.key) continue;
        const spread = Math.max(...p.living.map(u => Math.abs(gate.axis === "y" ? u.slotX : u.slotY) + u.stats.radius)) * 2;
        if (gate.width < radius * 2) continue;
        const depth = p.squad[gate.axis];
        const direction = depth < gate.near && destination[gate.axis] > gate.far ? 1 :
          depth > gate.far && destination[gate.axis] < gate.near ? -1 : 0;
        if (!direction || (this.completed.get(p.squad.id)?.key === gate.key &&
            this.completed.get(p.squad.id)?.direction === direction)) continue;
        const side = gate.side + gate.width / 2;
        const lip = direction === 1 ? gate.near : gate.far;
        const exit = direction === 1 ? gate.far : gate.near;
        const mouth = at(gate.axis, lip - direction * (radius + cfg.mouthClearance), side);
        const leaving = at(gate.axis, exit + direction * (radius + cfg.mouthClearance), side);
        const cost = separation(p.squad, mouth) + separation(destination, leaving);
        if (gate.width >= spread) {
          const gap = spread / 2;
          const entry = at(gate.axis, lip - direction * (gap + 1), side);
          const exitPoint = at(gate.axis, exit + direction * (gap + 1), side);
          if (cost < wideCost && terrain.canMove(p.squad, entry, gap) && terrain.canMove(entry, exitPoint, gap))
            wideCost = cost;
          continue;
        }
        if (cost >= nearest || !terrain.canMove(p.squad, mouth, radius)) continue;
        const files = gate.width >= radius * 4 + cfg.fileGap ? 2 : 1;
        const candidate: Crossing = {
          gate, direction, files, radius, order: [], rank: this.rank,
          granted: false, parking: { x: p.squad.x, y: p.squad.y }, admitted: new Set(),
        };
        if (!this.clearFiles(candidate)) continue;
        selected = candidate;
        nearest = cost;
      }
      if (!selected || wideCost <= nearest) continue;
      const { gate, direction } = selected;
      selected.order = [...p.living]
        .sort((a, b) => direction * (b[gate.axis] - a[gate.axis]) ||
          Math.abs(a[across(gate.axis)] - gate.side - gate.width / 2) -
          Math.abs(b[across(gate.axis)] - gate.side - gate.width / 2) || a.id - b.id)
        .map(u => u.id);
      this.rank++;
      if (cfg.reviewPermits) selected.lease = {
        progress: -Infinity, lastProgress: time, draining: false, targetSquad: command.targetSquad,
      };
      this.crossings.set(p.squad.id, selected);
    }

    const tickets = new Map<string, [number, Crossing][]>();
    for (const entry of this.crossings) {
      const key = entry[1].gate.key;
      const row = tickets.get(key) ?? [];
      row.push(entry);
      tickets.set(key, row);
    }
    for (const row of tickets.values()) {
      const order = row.sort((a, b) => a[1].rank - b[1].rank);
      const hold = draining.find(c => c.gate.key !== order[0][1].gate.key && overlaps(c.gate, order[0][1].gate));
      if (hold && !order.some(([, c]) => c.lease?.draining)) {
        for (const [id, c] of order) this.park(live.get(id)!, c, hold);
        continue;
      }
      const first = order.find(([, ticket]) => ticket.granted) ??
        order.reduce((best, entry) => {
          const score = ([id, c]: [number, Crossing]) => Math.abs(live.get(id)!.squad[c.gate.axis] -
            (c.direction === 1 ? c.gate.near : c.gate.far));
          return score(entry) < score(best) ? entry : best;
        });
      if (!first[1].granted && first[1].lease) first[1].lease.lastProgress = time;
      first[1].granted = true;
      for (const [id, ticket] of order) {
        const p = live.get(id)!;
        if (ticket.lease?.draining) this.evacuate(p, ticket);
        else if (ticket.granted) this.march(p, ticket);
        else this.park(p, ticket, first[1]);
      }
    }
  }

  private occupies(u: Soldier, gate: Gate): boolean {
    const edge = u[across(gate.axis)], depth = u[gate.axis], r = u.stats.radius;
    return depth + r > gate.near && depth - r < gate.far &&
      edge + r > gate.side && edge - r < gate.side + gate.width;
  }

  private review(p: SquadPosition, c: Crossing, command: RegimentCommand | undefined, target: Point | undefined,
    index: SpatialIndex, time: number, dt: number): boolean {
    const lease = c.lease!, { gate, direction } = c;
    const occupied = p.living.some(u => this.occupies(u, gate));
    if (lease.draining) return !occupied;
    const depth = (target ?? command?.destination)?.[gate.axis];
    const approach = direction === 1 ? gate.near : gate.far, exit = direction === 1 ? gate.far : gate.near;
    const changed = !command || (command.targetSquad !== undefined && !target) ||
      depth === undefined || (depth - exit) * direction <= 0;
    if (changed || (!occupied && command?.targetSquad !== lease.targetSquad)) {
      if (!occupied) return true;
      lease.draining = true;
      return false;
    }
    if (!c.granted) return false; // The head of the queue owns the progress clock.
    const progressTimeout = this.terrain.traversal!.passage!.recoveryWindow;
    const center = gate.side + gate.width / 2, side = across(gate.axis);
    const progress = p.living.reduce((sum, u) => sum + Math.min((exit - approach) * direction + c.radius,
      (u[gate.axis] - approach) * direction - Math.max(0, Math.abs(u[side] - center) - gate.width / 2)), 0)
      / p.living.length;
    if (progress > lease.progress + 0.25) {
      lease.progress = progress;
      lease.lastProgress = time;
    }
    const waitingBeforeEntry = command?.waiting && !occupied;
    if (!waitingBeforeEntry && time - lease.lastProgress < progressTimeout) return false;
    const front = p.living.filter(u => c.admitted.has(u.id) && (u[gate.axis] - exit) * direction < c.radius);
    const liveFront = front.length ? front : p.living;
    const tick = Math.round(time / dt);
    const holdingLegally = liveFront.every(u => u.stats.speed === 0 || (u.control?.untilTick ?? 0) > tick) ||
      liveFront.some(u => {
        const reach = this.terrain.attackRange(u);
        return index.nearby(u.x, u.y, reach, u.team === 0 ? 1 : 0).some(enemy =>
          enemy.hp > 0 && separation(u, enemy) <= reach + enemy.stats.radius &&
          this.terrain.canAttack(u, enemy, u.kind === "archer"));
      });
    if (holdingLegally) {
      lease.lastProgress = time;
      return false;
    }
    if (waitingBeforeEntry) return true;
    // Do not repeatedly jump the queue. A still occupied throat remains reserved only for exit.
    this.retry.set(p.squad.id, { key: gate.key, until: time + progressTimeout });
    lease.draining = true;
    return !occupied;
  }

  private evacuate(p: SquadPosition, c: Crossing): void {
    const { gate, direction } = c, axis = gate.axis;
    const pad = c.radius + this.terrain.traversal!.passage!.mouthClearance;
    for (const u of p.living) {
      if (!this.occupies(u, gate)) continue;
      const side = u[across(axis)];
      const ends = [at(axis, direction === 1 ? gate.far + pad : gate.near - pad, side),
        at(axis, direction === 1 ? gate.near - pad : gate.far + pad, side)];
      const goal = ends.find(end => this.terrain.canMove(u, end, u.stats.radius));
      this.set(p, u, c, goal ?? u, "evacuate");
    }
  }

  private lane(c: Crossing, file: number): number {
    const pitch = c.radius * 2 + this.terrain.traversal!.passage!.fileGap;
    return c.gate.side + c.gate.width / 2 + (file - (c.files - 1) / 2) * pitch;
  }

  private clearFiles(c: Crossing): boolean {
    const pad = c.radius + this.terrain.traversal!.passage!.mouthClearance;
    for (let lane = 0; lane < c.files; lane++) {
      const side = this.lane(c, lane);
      if (!this.terrain.canMove(at(c.gate.axis, c.gate.near - pad, side),
        at(c.gate.axis, c.gate.far + pad, side), c.radius)) return false;
    }
    return true;
  }

  private set(p: SquadPosition, u: Soldier, c: Crossing, goal: Point, phase: PassageInstruction["phase"]): void {
    this.squads.add(p.squad.id);
    const safe = this.terrain.isFree(goal, u.stats.radius) ? goal : { x: u.x, y: u.y };
    this.goals.set(u.id, { goal: safe, phase, gate: c.gate.key, files: c.files });
  }

  private park(p: SquadPosition, c: Crossing, active: Crossing): void {
    const cross = across(c.gate.axis), center = c.gate.side + c.gate.width / 2;
    for (const u of p.living) {
      let x = c.parking.x + u.slotX, y = c.parking.y + u.slotY;
      if (active.direction !== c.direction) {
        const outer = c.parking[cross] < center ? -1 : 1;
        const side = center + outer * (c.gate.width / 2 + c.radius * 4 + 8);
        if (cross === "x") x = side + u.slotX;
        else y = side + u.slotY;
        if (this.approachMountedQueue && p.squad.kind === "cavalry") {
          const axis = c.gate.axis, direction = c.direction;
          const mouth = direction === 1 ? c.gate.near : c.gate.far;
          const slot = axis === "x" ? u.slotX : u.slotY;
          const pad = this.terrain.traversal!.passage!.mouthClearance + 4 * c.radius;
          const depth = direction * Math.max(direction * (c.parking[axis] + slot), direction * (mouth + slot) - pad);
          const shoulder = at(axis, depth, side + (cross === "x" ? u.slotX : u.slotY));
          if (this.terrain.canMove(u, shoulder, u.stats.radius)) ({ x, y } = shoulder);
        }
      }
      this.set(p, u, c, { x, y }, "queue");
    }
    p.squad.advancing = false;
  }

  private march(p: SquadPosition, c: Crossing): void {
    const { gate, direction, radius } = c;
    const axis = gate.axis, cross = across(axis);
    const lip = direction === 1 ? gate.near : gate.far;
    const exit = direction === 1 ? gate.far : gate.near;
    const pad = radius + this.terrain.traversal!.passage!.mouthClearance;
    const finish = exit + direction * (radius + 1);
    const offsets = p.living.map(u => direction * (axis === "x" ? u.slotX : u.slotY));
    const rallyDepth = exit + direction * (pad * 2 + Math.max(0, -Math.min(...offsets)));
    const rally = at(axis, rallyDepth, gate.side + gate.width / 2);
    // Only unfold when all living soldiers have physically cleared the lip and
    // the canonical offsets fit. An officer is not needed to release the gate.
    if (p.living.every(u => (u[axis] - finish) * direction >= 0) &&
        p.living.every(u => this.terrain.isFree({ x: rally.x + u.slotX, y: rally.y + u.slotY }, u.stats.radius))) {
      Object.assign(p.squad, rally);
      this.restoreSlots(p);
      this.completed.set(p.squad.id, { key: gate.key, direction });
      this.crossings.delete(p.squad.id);
      return;
    }
    const live = new Map(p.living.map(u => [u.id, u]));
    const gap = radius * 2 + this.terrain.traversal!.passage!.fileGap;
    for (let file = 0; file < c.files; file++) {
      const side = this.lane(c, file);
      const line = c.order.flatMap((id, i) => {
        const unit = live.get(id);
        return i % c.files === file && unit ? [unit] : [];
      });
      const staged = lip - direction * pad;
      for (const u of line)
        if ((u[axis] - staged) * direction > 1 && Math.abs(u[cross] - side) <= u.stats.radius)
          c.admitted.add(u.id);
      // Admit only one aligning soldier per lane. The rest move up in their
      // current columns so same-depth soldiers cannot queue across one another.
      if (!line.some(u => c.admitted.has(u.id) && (u[axis] - lip) * direction < gap)) {
        const next = line.filter(u => !c.admitted.has(u.id)).sort((a, b) =>
          (b[axis] - a[axis]) * direction ||
          Math.abs(a[cross] - side) - Math.abs(b[cross] - side) || a.id - b.id)[0];
        if (next) c.admitted.add(next.id);
      }
      const leaving = at(axis, exit + direction * (pad + 2), side);
      const ordered = line.sort((a, b) => (b[axis] - a[axis]) * direction || a.id - b.id);
      let predecessor: Soldier | undefined;
      for (const u of ordered) {
        if ((u[axis] - finish) * direction >= 0) {
          this.set(p, u, c, { x: rally.x + u.slotX, y: rally.y + u.slotY }, "egress");
        } else if (c.admitted.has(u.id)) {
          const clear = this.terrain.canMove(u, leaving, u.stats.radius);
          const goal = clear ? { ...leaving } : Math.abs(staged - u[axis]) >= 0.30 && (u[axis] - staged) * direction < 0
            ? at(axis, staged, u[cross]) : at(axis, staged, side);
          if (clear && predecessor && (predecessor[axis] - finish) * direction < 0) {
            goal[axis] = direction * Math.max(u[axis] * direction, predecessor[axis] * direction - gap);
          }
          this.set(p, u, c, goal, "file");
          predecessor = u;
        } else {
          const row = Math.floor(c.order.indexOf(u.id) / Math.ceil(Math.sqrt(c.order.length)));
          const wait = staged - direction * gap * (1.5 + row);
          this.set(p, u, c, at(axis, direction * Math.max(u[axis] * direction, wait * direction), u[cross]), "queue");
        }
      }
    }
    p.squad.advancing = true;
  }

  private restoreSlots(p: SquadPosition): void {
    const slots = p.squad.slots;
    if (!slots) return;
    const direction = p.squad.team === 0 ? 1 : -1;
    const ranks = p.living.filter(u => !u.leader && u.slotIndex !== undefined);
    const occupied = ranks.map(u => u.slotIndex!).sort((a, b) =>
      (slots[a].y - slots[b].y) * direction || slots[a].x - slots[b].x);
    ranks.sort((a, b) => (a.y - b.y) * direction || a.id - b.id);
    // Match the newly available rows by physical depth and then by side. This
    // fills earlier losses without assigning the final soldier through a full rank.
    for (let start = 0; start < occupied.length;) {
      let end = start + 1;
      while (end < occupied.length && slots[occupied[end]].y === slots[occupied[start]].y) end++;
      const row = ranks.slice(start, end).sort((a, b) => a.x - b.x || a.id - b.id);
      row.forEach((unit, i) => {
        const index = occupied[start + i];
        unit.slotIndex = index;
        unit.slotX = slots[index].x;
        unit.slotY = slots[index].y;
      });
      start = end;
    }
  }
}

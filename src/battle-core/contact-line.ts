import type { Point, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SpatialIndex } from "./spatial-index";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";

interface RankSlot { id: number; side: number; row: number }
interface Line {
  unitGroup: SquadPosition;
  forward: Point;
  side: Point;
  depth: number;
  center: number;
  pitch: number;
  halfWidth: number;
  coordinated: boolean;
  slots: RankSlot[];
}
export interface LineOrder {
  readonly point: Point;
  readonly lineSquad: number;
  readonly row: number;
  readonly role: "rank" | "fill" | "outer" | "reserve" | "extension";
  readonly slot?: number;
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
  private readonly axes = new Map<number, { enemy: number; forward: Point; center: number }>();
  private readonly paired = new Map<number, number>();
  constructor(private readonly contactDistance: number) {}

  get(id: number): LineOrder | undefined { return this.orders.get(id); }

  inspect() {
    return [...this.orders].map(([id, order]) => ({ id, ...order, point: { ...order.point } }));
  }

  update(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, index: SpatialIndex, transit?: ReadonlySet<number>): void {
    this.orders.clear();
    const retained = new Map<string, number>();
    if (terrain.highland) return;
    const groups = positions.filter(p => melee(p) && !transit?.has(p.squad.id));
    const byId = new Map(positions.map(p => [p.squad.id, p]));
    const lines: Line[] = [];
    const claimed = new Set<number>(), reservedGroups = new Set<number>();
    for (const p of groups) {
      const command = commands.get(p.squad.regimentId!);
      const enemy = byId.get(command?.targetSquad ?? -1);
      if (!enemy || !command) continue;
      const previous = this.axes.get(p.squad.id);
      const dx = Math.sin(command.heading), dy = -Math.cos(command.heading);
      const held = previous?.enemy === enemy.squad.id ? previous : undefined;
      const forward = held ? held.forward :
        Math.abs(dx) > Math.abs(dy) ? { x: Math.sign(dx), y: 0 } : { x: 0, y: Math.sign(dy) };
      const side = { x: -forward.y, y: forward.x };
      const normal = p.squad.slots ?? p.squad.deploymentSlots;
      if (!normal?.length) continue;
      const ranks = [...new Set(normal.map(s => Math.abs(s.y)))].sort((a, b) => a - b);
      const radius = Math.max(...p.living.map(u => u.stats.radius));
      const pitch = ranks[1] ?? radius * 2;
      const halfWidth = Math.max(...normal.map(s => Math.abs(s.x))) + radius;
      // Don't move neighboring lines into one another as individual targets
      // walk across their frontage. Rebase only once this contact is over.
      const center = held?.center ?? dot(p.squad, side);
      const ahead = Math.max(...p.living.map(u => dot(u, forward)));
      let front: Soldier | undefined;
      for (const candidate of enemy.living) {
        if (Math.abs(dot(candidate, side) - center) > halfWidth + pitch ||
            dot(candidate, forward) < ahead - pitch ||
            (front && dot(candidate, forward) >= dot(front, forward))) continue;
        const near = p.living.find(u => distance(u, candidate) <= this.contactDistance &&
          terrain.canAttack(u, candidate, false));
        if (near) front = candidate;
      }
      if (!front) continue;
      this.axes.set(p.squad.id, { enemy: enemy.squad.id, forward, center });
      // Largest allied/enemy discs can both stand here. Additional ranks do not
      // get extra reach; a pike can sometimes hit over the nearest ranks.
      const depth = dot(front, forward) - radius - front.stats.radius - 2;
      lines.push({ unitGroup: p, forward, side, depth, center, pitch, halfWidth,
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
    for (const l of lines) {
      const { unitGroup: p, pitch } = l;
      const squadId = p.squad.id;
      if (reservedGroups.has(squadId)) continue;
      const partner = this.paired.get(squadId);
      const help = l.coordinated ? groups.filter(q => {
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
      const waiting = [...(backup?.living ?? [])];
      const ranks = new Map(p.living.map(u => [u.slotIndex, u]));
      const plan = (u: Soldier, s: RankSlot, role: LineOrder["role"], lateral = s.side): boolean => {
        if (u.stats.speed === 0) return false;
        let point = worldPoint(l, l.center + lateral, l.depth - (s.row - 1) * pitch);
        if (!terrain.canMove(u, point, u.stats.radius)) {
          if (role === "fill" || role === "extension") return false;
          const fallback = worldPoint(l, l.center + s.side, l.depth - (s.row - 1) * pitch);
          point = terrain.canMove(u, fallback, u.stats.radius) ? fallback : { x: u.x, y: u.y };
        }
        this.orders.set(u.id, { point, lineSquad: squadId, row: s.row, role, slot: s.id });
        claimed.add(u.id);
        return true;
      };
      for (const s of l.slots.filter(s => s.row <= 3)) {
        const occupant = ranks.get(s.id);
        if (occupant && !claimed.has(occupant.id)) {
          plan(occupant, s, "rank");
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
            (other || currentRow > s.row) && !u.leader &&
            distance(u, goal) <= pitch * (other ? 9 : l.coordinated ? 4 : 2.25);
        }).sort((a, b) => Number(b.id === old) - Number(a.id === old) ||
          Number(a.squad !== squadId) - Number(b.squad !== squadId) ||
          distance(a, goal) - distance(b, goal) || a.id - b.id);
        for (const u of candidates) {
          const occupied = blocksReplacement(u, goal, index);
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
      for (const u of waiting) {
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
    this.replacements.clear();
    for (const [key, id] of retained) this.replacements.set(key, id);
  }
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

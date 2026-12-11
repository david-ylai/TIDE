import type { ContactPlanner, LineOrder } from "./contact-line";
import type { Point, Soldier } from "./domain";
import type { RegimentCommand } from "./regiment-formation";
import type { SpatialIndex } from "./spatial-index";
import type { SquadPosition } from "./squad-tactics";
import type { BattleTerrain } from "./terrain";
import { attackWindows, frontageDistance as distance, projection as dot, reachWindow, type WindowRoute } from "./frontage-windows";

type Stage = NonNullable<LineOrder["stage"]>;
const center = (units: readonly Point[]) => units.reduce((a, p) =>
  ({ x: a.x + p.x / units.length, y: a.y + p.y / units.length }), { x: 0, y: 0 });
const basis = (a: Point, b: Point) => {
  const d = distance(a, b) || 1;
  const forward = { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  return { forward, side: { x: -forward.y, y: forward.x } };
};
const offset = (p: Point, f: Point, s: Point, x: number, y: number): Point =>
  ({ x: p.x + s.x * x + f.x * y, y: p.y + s.y * x + f.y * y });

/** Phase A only: normal formation march, then shared local frontage, without army-level rerouting. */
export class EffectiveFrontage implements ContactPlanner {
  readonly stable = true;
  readonly activeFronts = true;
  private readonly orders = new Map<number, LineOrder>();
  private readonly zones = new Map<number, number>();
  private readonly contacted = new Set<number>();
  private readonly routes = new Map<number, WindowRoute>();
  private readonly planned = new Map<number, { expires: number; topology: string; orders: Map<number, LineOrder> }>();
  private axis?: ReturnType<typeof basis>;
  private terrainRevision = -1;

  constructor(private readonly softCollision: number) {}
  get(id: number) { return this.orders.get(id); }
  inspect() { return [...this.orders].map(([id, order]) => ({ ...order, id, point: { ...order.point } })); }
  shouldMove(u: Soldier, order: LineOrder) {
    return !order.reason && distance(u, order.point) > u.stats.radius * .34;
  }

  update(positions: readonly SquadPosition[], _commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, index: SpatialIndex, transit?: ReadonlySet<number>, time = 0) {
    this.orders.clear();
    if (terrain.highland) return;
    const sides = [0, 1].map(team => positions.filter(p => p.squad.team === team));
    if (!sides[0].length || !sides[1].length) return;
    this.axis ??= basis(center(sides[0]), center(sides[1]));
    const { side } = this.axis;
    if (this.terrainRevision !== terrain.navigation.revision) {
      this.planned.clear();
      this.routes.clear();
      this.terrainRevision = terrain.navigation.revision;
    }
    for (const team of [0, 1] as const) {
      const forward = team === 0 ? this.axis.forward : { x: -this.axis.forward.x, y: -this.axis.forward.y };
      const other = team === 0 ? 1 : 0;
      const groups = sides[team].filter(p => p.squad.regimentId && p.squad.kind === "infantry" &&
        !transit?.has(p.squad.id) && p.living.some(u => u.stats.speed > 0 && !u.garrison));
      const ready = new Set<number>();
      const claimed: { point: Point; radius: number }[] = [];
      for (const p of groups) for (const u of p.living) {
        if (!index.nearby(u.x, u.y, terrain.attackRange(u), other).some(e =>
          e.hp > 0 && distance(u, e) <= terrain.attackRange(u) + e.stats.radius && terrain.canAttack(u, e, false))) continue;
        ready.add(u.id);
        claimed.push({ point: u, radius: u.stats.radius });
      }
      for (const p of groups) {
        const actual = center(p.living), id = p.squad.id;
        if (!this.zones.has(id)) this.zones.set(id, dot(actual, side));
        const lane = this.zones.get(id)!;
        const radius = Math.max(...p.living.map(u => u.stats.radius));
        const width = Math.max(42, ...p.living.map(u => Math.abs(u.slotX) + 25));
        const foes = index.nearby(actual.x, actual.y, 102, other)
          .filter(e => e.hp > 0 && Math.abs(dot(e, side) - lane) <= width + radius * 2 &&
            terrain.canAttack(actual, e, false))
          .sort((a, b) => dot(a, forward) - dot(b, forward) || a.id - b.id);
        const canDefend = p.living.some(u => ready.has(u.id));
        if (!foes.length && !canDefend) { this.planned.delete(id); continue; }
        const closest = foes.reduce((min, e) =>
          Math.min(min, ...p.living.map(u => distance(u, e))), Infinity);
        const wasInContact = this.contacted.has(id);
        const infantryClose = closest <= 35 || canDefend;
        if (infantryClose) this.contacted.add(id);
        if (!infantryClose && !(wasInContact && closest <= 49) && closest > 53) continue;
        if (!infantryClose && !wasInContact && !terrain.definition.obstacles.length &&
            !groups.some(q => q !== p && dot(q, forward) > dot(p, forward) + radius * 2 &&
              Math.abs(dot(q, side) - lane) < width)) {
          this.prepare(p, actual, forward, side, radius, terrain);
          continue;
        }
        const stage: Stage = infantryClose || closest <= 49 ? "engage" : "breakthrough";
        this.engage(p, foes, lane, actual, forward, side, radius, width, ready, claimed, terrain, index, time, stage);
      }
    }
  }

  private prepare(p: SquadPosition, actual: Point, forward: Point, side: Point, radius: number, terrain: BattleTerrain) {
    const width = Math.max(...p.living.map(u => Math.abs(u.slotX))) * 2;
    const stride = radius * 2 + .8;
    const columns = Math.max(3, Math.floor(width / stride) + 3);
    const sorted = [...p.living].sort((a, b) => Math.abs(a.slotY) - Math.abs(b.slotY) || a.slotX - b.slotX || a.id - b.id);
    if (!terrain.canMove(actual, offset(actual, forward, side, 0, stride), columns * stride * .5)) return;
    const depth = (Math.ceil(sorted.length / columns) - 1) * stride * .5;
    for (let begin = 0; begin < sorted.length; begin += columns) {
      const row = sorted.slice(begin, begin + columns).sort((a, b) => a.slotX - b.slotX || a.id - b.id);
      row.forEach((u, i) => this.put(u, "rank", "prepare",
        offset(actual, forward, side, (i - (row.length - 1) / 2) * stride, depth + stride - Math.floor(begin / columns) * stride)));
    }
  }

  private engage(p: SquadPosition, foes: readonly Soldier[], lane: number, actual: Point, forward: Point,
    side: Point, radius: number, width: number, ready: ReadonlySet<number>, claimed: { point: Point; radius: number }[],
    terrain: BattleTerrain, index: SpatialIndex, time: number, stage: Stage) {
    const id = p.squad.id;
    const live = new Map(foes.map(u => [u.id, u]));
    const topology = `${stage}:${p.living.length}:${foes.map(e => e.id).sort((a, b) => a - b).join(",")}`;
    const saved = this.planned.get(id);
    if (saved && saved.expires > time && saved.topology === topology) {
      for (const u of p.living) {
        const route = this.routes.get(u.id), order = saved.orders.get(u.id);
        if (ready.has(u.id)) this.put(u, "rank", "engage", u);
        else if (order) this.orders.set(u.id, order);
        if (route && !ready.has(u.id)) claimed.push({ point: route.space, radius: u.stats.radius });
      }
      return;
    }
    const range = Math.max(...p.living.map(u => terrain.attackRange(u)));
    const front = foes[0];
    const end = front ? dot(front, forward) + radius * (stage === "breakthrough" ? 3 : 1.8) : dot(actual, forward) + 30;
    const accepts = (q: Point) => Math.abs(dot(q, side) - lane) < width && dot(q, forward) <= end &&
      distance(q, actual) < 80;
    const windows = attackWindows(radius, range, foes, forward, accepts, terrain, index, this.softCollision);
    const ranked = [...p.living].sort((a, b) => Number(this.routes.has(b.id)) - Number(this.routes.has(a.id)) ||
      (front ? distance(a, front) - distance(b, front) : 0) || a.id - b.id);
    for (const u of ranked) {
      if (ready.has(u.id)) { this.routes.delete(u.id); this.put(u, "rank", "engage", u); continue; }
      const old = this.routes.get(u.id);
      const target = old && live.get(old.target);
      const retained = old && target && accepts(old.space) && terrain.canAttack(old.space, target, false) &&
        distance(old.space, target) <= terrain.attackRange(u) + target.stats.radius ? old.space : undefined;
      const route = reachWindow(u, windows, claimed, terrain, index, accepts, this.softCollision, retained);
      if (!route) {
        this.routes.delete(u.id);
        this.put(u, "reserve", stage, u, windows.length ? "blocked" : "no-window");
        continue;
      }
      this.routes.set(u.id, route);
      claimed.push({ point: route.space, radius: u.stats.radius });
      this.put(u, "rank", stage, route.advance);
    }
    this.planned.set(id, { expires: time + .18, topology,
      orders: new Map(p.living.map(u => [u.id, this.orders.get(u.id)!])) });
  }

  private put(u: Soldier, role: LineOrder["role"], stage: Stage, point: Point, reason?: LineOrder["reason"]) {
    this.orders.set(u.id, { lineSquad: u.squad, row: 0, role, stage, point: { x: point.x, y: point.y }, reason });
  }
}

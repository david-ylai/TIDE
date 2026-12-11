import type { Point } from "./domain";
import type { Rect } from "./domain";
import type { BattleRules } from "./rules";
import type { DecisionSchedule } from "./decision-schedule";

export function createTerrainNavigation(
  rules: BattleRules,
) {
  const { highlandNav: highlandNavigationRules } = rules;

  function segmentInterval(
    a: Point,
    b: Point,
    box: Rect,
    margin = 0,
  ): [number, number] | null {
    let low = 0,
      high = 1;
    for (const axis of ["x", "y"] as const) {
      const d = b[axis] - a[axis],
        min = box[axis] - margin,
        max = min + (axis === "x" ? box.width : box.height) + margin * 2;
      if (Math.abs(d) < 1e-8) {
        if (a[axis] <= min || a[axis] >= max) return null;
        continue;
      }
      const p = (min - a[axis]) / d,
        q = (max - a[axis]) / d;
      low = Math.max(low, Math.min(p, q));
      high = Math.min(high, Math.max(p, q));
      if (low >= high) return null;
    }
    return [low, high];
  }

  /** Small visibility graph, cached per regiment. Never invoked by individual steering. */
  class TerrainNavigation {
    debugRoutes() {
      return [...this.routes].map(([key, route]) => ({
        key, targetId: route.targetId, target: { ...route.target }, clearance: route.clearance,
        points: route.points.map(point => ({ ...point })),
      }));
    }
    searches = 0;
    private obstacleRevision = 0;
    get revision(): number { return this.obstacleRevision; }
    replaceWalls(walls: readonly Rect[]): void {
      this.walls = walls;
      this.graphs.clear();
      this.routes.clear();
      this.obstacleRevision++;
    }
    private readonly routes = new Map<
      string,
      { target: Point; points: Point[]; targetId?: number; from?: Point; clearance?: number }
    >();
    private readonly graphs = new Map<
      number,
      { nodes: Point[]; costs: number[][] }
    >();
    constructor(
      private walls: readonly Rect[],
      private readonly free: (p: Point, radius: number) => boolean,
    ) {}
    clear(a: Point, b: Point, radius: number): boolean {
      return (
        this.free(b, radius) &&
        !this.walls.some((r) => segmentInterval(a, b, r, radius))
      );
    }
    route(
      key: string,
      from: Point,
      to: Point,
      radius: number,
      decisions?: DecisionSchedule,
      targetId?: number,
      strict = false,
    ): Point[] {
      const project = (source: Point): Point => {
        let p = { x: source.x, y: source.y };
        for (const r of this.walls)
          if (
            p.x > r.x - radius &&
            p.x < r.x + r.width + radius &&
            p.y > r.y - radius &&
            p.y < r.y + r.height + radius
          ) {
            const choices = [
              { x: r.x - radius - 1, y: p.y },
              { x: r.x + r.width + radius + 1, y: p.y },
              { x: p.x, y: r.y - radius - 1 },
              { x: p.x, y: r.y + r.height + radius + 1 },
            ];
            p =
              choices
                .filter((q) => this.free(q, radius))
                .sort(
                  (a, b) =>
                    Math.hypot(a.x - p.x, a.y - p.y) -
                    Math.hypot(b.x - p.x, b.y - p.y),
                )[0] ?? p;
          }
        return p;
      };
      if (!strict) {
        from = project(from);
        to = project(to);
      } else {
        from = { x: from.x, y: from.y };
        to = { x: to.x, y: to.y };
      }
      const old = this.routes.get(key);
      if (strict) {
        if (!this.free(from, radius) || !this.free(to, radius)) {
          this.routes.set(key, { target: { ...to }, points: [], targetId, clearance: radius });
          return [];
        }
        if (old && !old.points.length && old.clearance === radius && old.targetId === targetId &&
            old.from?.x === from.x && old.from.y === from.y && old.target.x === to.x && old.target.y === to.y)
          return old.points;
      }
      if (old?.points.length && old.targetId === targetId && (!strict || old.clearance === radius)) {
        const near = Math.hypot(old.target.x - to.x, old.target.y - to.y) <
          highlandNavigationRules.targetDrift;
        const previous = old.points.at(-2);
        if (
          (near || (!strict && decisions?.due("pathPlanning") === false)) &&
          (!previous || this.clear(previous, to, radius)) &&
          old.points.some((p) => this.clear(from, p, radius))
        ) {
          // Delay a discretionary route refresh, not an invalid or retargeted route.
          if (near) {
            old.points[old.points.length - 1] = { ...to };
            old.target = { ...to };
          }
          return old.points;
        }
      }
      if (strict && this.clear(from, to, radius)) {
        const points = [{ ...from }, { ...to }];
        this.routes.set(key, { target: { ...to }, points, targetId, clearance: radius });
        return points;
      }
      decisions?.record("pathPlanning");
      this.searches++;
      let graph = this.graphs.get(radius);
      if (!graph) {
        const corners: Point[] = [],
          pad = radius + 1;
        for (const r of this.walls)
          for (const x of [r.x - pad, r.x + r.width + pad])
            for (const y of [r.y - pad, r.y + r.height + pad])
              if (this.free({ x, y }, radius)) corners.push({ x, y });
        graph = {
          nodes: corners,
          costs: corners.map((a) =>
            corners.map((b) =>
              this.clear(a, b, radius)
                ? Math.hypot(a.x - b.x, a.y - b.y)
                : Infinity,
            ),
          ),
        };
        this.graphs.set(radius, graph);
      }
      const nodes: Point[] = [{ ...from }, { ...to }, ...graph.nodes];
      const dist = nodes.map(() => Infinity),
        parent = nodes.map(() => -1),
        seen = new Set<number>();
      dist[0] = 0;
      for (let k = 0; k < nodes.length; k++) {
        let at = -1;
        for (let i = 0; i < nodes.length; i++)
          if (!seen.has(i) && (at < 0 || dist[i] < dist[at])) at = i;
        if (at < 0 || !Number.isFinite(dist[at])) break;
        if (at === 1) break;
        seen.add(at);
        for (let i = 0; i < nodes.length; i++)
          if (!seen.has(i)) {
            const edge =
              at >= 2 && i >= 2
                ? graph.costs[at - 2][i - 2]
                : this.clear(nodes[at], nodes[i], radius)
                  ? Math.hypot(nodes[i].x - nodes[at].x, nodes[i].y - nodes[at].y)
                  : Infinity;
            const cost = dist[at] + edge;
            if (cost < dist[i]) {
              dist[i] = cost;
              parent[i] = at;
            }
          }
      }
      const points: Point[] = [];
      if (Number.isFinite(dist[1]))
        for (let i = 1; i >= 0; i = parent[i]) {
          points.unshift(nodes[i]);
          if (i === 0) break;
        }
      this.routes.set(key, {
        target: { ...to }, points, targetId,
        ...(strict ? { from: { ...from }, clearance: radius } : {}),
      });
      return points;
    }
    waypoint(from: Point, points: readonly Point[], radius: number): Point {
      for (let i = points.length - 1; i >= 0; i--)
        if (this.clear(from, points[i], radius)) return points[i];
      return from;
    }
  }

  return { segmentInterval, TerrainNavigation };
}

export type TerrainNavigation = InstanceType<ReturnType<typeof createTerrainNavigation>["TerrainNavigation"]>;

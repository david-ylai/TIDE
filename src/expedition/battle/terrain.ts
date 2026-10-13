import { expeditionBalance as B } from "../data/balance";
import { terrains } from "../data/terrains";
import type { Point, Soldier, TerrainKind } from "../model";

export class BattleTerrain {
  readonly definition;
  constructor(readonly kind: TerrainKind) {
    this.definition = terrains[kind];
  }
  sample(
    x: number,
    y: number,
  ): { speed: number; range: number; charge: boolean } {
    return (
      this.definition.zones.find(
        (z) =>
          x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height,
      ) ?? { speed: 1, range: 1, charge: true }
    );
  }
  waypoint(from: Point, to: Point, radius = 6): Point {
    for (const o of this.definition.obstacles) {
      const crosses =
        Math.min(from.y, to.y) < o.y + o.height + radius &&
        Math.max(from.y, to.y) > o.y - radius;
      if (!crosses) continue;
      // Retain a reachable approach lane instead of sending both wings to one pixel.
      const laneX = this.slot({ x: to.x, y: o.y + o.height / 2 }, radius + 8).x;
      if (from.x < o.x + o.width + radius && from.x > o.x - radius) {
        return {
          x: laneX,
          y: from.y < o.y ? o.y - radius - 8 : o.y + o.height + radius + 8,
        };
      }
      if (to.x < o.x + o.width + radius && to.x > o.x - radius)
        return { x: laneX, y: to.y };
    }
    return to;
  }
  isFree(point: Point, radius: number): boolean {
    return (
      point.x >= radius + 10 &&
      point.x <= B.width - radius - 10 &&
      point.y >= radius + 10 &&
      point.y <= B.height - radius - 10 &&
      !this.definition.obstacles.some(
        (o) =>
          point.x > o.x - radius &&
          point.x < o.x + o.width + radius &&
          point.y > o.y - radius &&
          point.y < o.y + o.height + radius,
      )
    );
  }
  slot(point: Point, radius: number): Point {
    let x = Math.max(radius + 10, Math.min(B.width - radius - 10, point.x));
    const y = Math.max(radius + 10, Math.min(B.height - radius - 10, point.y));
    for (const o of this.definition.obstacles)
      if (
        y > o.y - radius &&
        y < o.y + o.height + radius &&
        x > o.x - radius &&
        x < o.x + o.width + radius
      )
        x = o.x < B.width / 2 ? o.x + o.width + radius : o.x - radius;
    return { x, y };
  }
  formationSlot(
    point: Point,
    slotX: number,
    clearance: number,
    radius: number,
  ): Point {
    if (!this.definition.obstacles.length) return this.slot(point, radius);
    // Move the row's center away from a wall; clamping each soldier independently
    // would give multiple columns the identical destination at the bridge edge.
    const center = this.slot({ x: point.x - slotX, y: point.y }, clearance);
    return this.slot({ x: center.x + slotX, y: point.y }, radius);
  }
  constrain(unit: Soldier): void {
    const r = unit.stats.radius;
    unit.x = Math.max(r + 10, Math.min(B.width - r - 10, unit.x));
    unit.y = Math.max(r + 10, Math.min(B.height - r - 10, unit.y));
    for (const o of this.definition.obstacles) {
      if (
        unit.x <= o.x - r ||
        unit.x >= o.x + o.width + r ||
        unit.y <= o.y - r ||
        unit.y >= o.y + o.height + r
      )
        continue;
      const distances = [
        unit.x - o.x + r,
        o.x + o.width + r - unit.x,
        unit.y - o.y + r,
        o.y + o.height + r - unit.y,
      ];
      const edge = distances.indexOf(Math.min(...distances));
      if (edge === 0) unit.x = o.x - r;
      if (edge === 1) unit.x = o.x + o.width + r;
      if (edge === 2) unit.y = o.y - r;
      if (edge === 3) unit.y = o.y + o.height + r;
    }
  }
}

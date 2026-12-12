import type { Point, Soldier } from "./domain";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import { pressureLegClear } from "./frontage-pressure";

export interface RangedLineRules {
  readonly approachRadii: number;
  readonly coordinated?: boolean;
}

/** Extra local progress when an archer's normal formation waypoint has stopped moving. */
export function firingApproach(unit: Soldier, enemy: Point, origin: Point, terrain: BattleTerrain,
  index: SpatialIndex, soft: number, rules: RangedLineRules): Point | undefined {
  const dx = enemy.x - unit.x, dy = enemy.y - unit.y;
  const stride = unit.stats.radius * rules.approachRadii;
  const angle = Math.atan2(dy, dx);
  const originGap = Math.hypot(unit.x - origin.x, unit.y - origin.y);
  for (const turn of [0, -.45, .45, -.9, .9, -1.4, 1.4]) {
    const point = { x: unit.x + Math.cos(angle + turn) * stride, y: unit.y + Math.sin(angle + turn) * stride };
    if (Math.hypot(point.x - origin.x, point.y - origin.y) > Math.max(stride * 4, originGap + stride * .4)) continue;
    if (pressureLegClear(unit, unit, point, terrain, index, soft)) return point;
  }
  return undefined;
}

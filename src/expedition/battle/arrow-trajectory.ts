import type { Point } from "../model";
import { highlandNavigationRules as H } from "../data/highlands";

export function arrowArcHeight(source: Point, target: Point): number {
  return (
    H.arrowArcHeight *
    Math.min(
      1,
      Math.hypot(target.x - source.x, target.y - source.y) / H.arrowArcDistance,
    )
  );
}
/** Concave parabola: its minimum over any obstacle interval is at an endpoint. */
export function arrowHeight(
  start: number,
  end: number,
  arc: number,
  t: number,
): number {
  return start + (end - start) * t + 4 * arc * t * (1 - t);
}

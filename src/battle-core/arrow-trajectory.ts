import type { Point } from "./domain";
import type { BattleRules } from "./rules";

export function arrowArcHeightFor(
  source: Point,
  target: Point,
  { arrowArcHeight, arrowArcDistance }: Pick<BattleRules["highlandNav"], "arrowArcHeight" | "arrowArcDistance">,
): number {
  return arrowArcHeight * Math.min(
    1,
    Math.hypot(target.x - source.x, target.y - source.y) / arrowArcDistance,
  );
}

export function createArrowTrajectory(rules: BattleRules) {
  const arrowArcHeight = (source: Point, target: Point) =>
    arrowArcHeightFor(source, target, rules.highlandNav);
  /** Concave parabola: its minimum over any obstacle interval is at an endpoint. */
  function arrowHeight(
    start: number,
    end: number,
    arc: number,
    t: number,
  ): number {
    return start + (end - start) * t + 4 * arc * t * (1 - t);
  }

  return { arrowArcHeight, arrowHeight };
}

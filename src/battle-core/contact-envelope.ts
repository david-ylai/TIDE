import type { Point, Soldier } from "./domain";
import { projection as dot } from "./frontage-windows";

export interface ShoulderBand {
  readonly left: number;
  readonly right: number;
}

/** A live local outline. Excludes deeper reserves, so it cannot authorize a
 * wide rear raid or an approach past the back of the contact area. */
export function contactEnvelope(foes: readonly Soldier[], forward: Point, side: Point, radius: number) {
  if (!foes.length) return;
  const front = Math.min(...foes.map(foe => dot(foe, forward)));
  const slice = radius * 2;
  const bands = new Map<number, { left: number; right: number }>();
  let deepest = front;
  for (const foe of foes) {
    const depth = dot(foe, forward);
    if (depth > front + radius * 6.0) continue;
    deepest = Math.max(deepest, depth);
    const lateral = dot(foe, side), key = Math.floor((depth - front) / slice);
    const band = bands.get(key) ?? { left: Infinity, right: -Infinity };
    // Include body radius, not only centers.
    band.left = Math.min(band.left, lateral - foe.stats.radius);
    band.right = Math.max(band.right, lateral + foe.stats.radius);
    bands.set(key, band);
  }
  const rows = [...bands.entries()].sort(([a], [b]) => a - b);
  const bandAt = (point: Point): ShoulderBand => {
    const depth = dot(point, forward);
    const key = Math.max(0, (depth - front) / slice - .5);
    for (let i = 1; i < rows.length; i++) {
      const [to, b] = rows[i];
      if (key > to) continue;
      const [from, a] = rows[i - 1];
      const weight = Math.max(0, (key - from) / (to - from));
      return { left: a.left + (b.left - a.left) * weight, right: a.right + (b.right - a.right) * weight };
    }
    return rows[rows.length - 1][1];
  };
  const accepts = (q: Point, opening?: Point) => {
    const depth = dot(q, forward), x = dot(q, side), edges = bandAt(q);
    const local = x >= edges.left - radius * 7 && x <= edges.right + radius * 7;
    if (!local || depth > Math.min(front + radius * 6, deepest + radius * .65)) return false;
    if (depth <= front + radius * 1.55) return true;
    if (x <= edges.left - radius * .45 || x >= edges.right + radius * .45) return true;
    return !!opening && Math.abs(x - dot(opening, side)) <= radius * 1.55 &&
      depth <= dot(opening, forward) + radius * 2.35;
  };
  return { front, bandAt, accepts };
}

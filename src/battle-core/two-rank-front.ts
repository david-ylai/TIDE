import type { Point, Soldier } from "./domain";
import type { BattleTerrain } from "./terrain";
import { projection as dot } from "./frontage-windows";

export interface TwoRankFront {
  readonly left: number;
  readonly right: number;
  readonly ranks: ReadonlyMap<number, number>;
}

/** Count body-wide opportunities on the live enemy face, not deployment slots.
 * Each opportunity admits a lead and a nearby follower; neither is tied to a coordinate. */
export function twoRankFront(units: readonly Soldier[], foes: readonly Soldier[], forward: Point, side: Point,
  lane: number, width: number, radius: number, range: number,
  terrain: Pick<BattleTerrain, "isFree" | "canAttack">, ranksWanted: 1 | 2 | 3 = 2): TwoRankFront | undefined {
  const stride = radius * 2 + .8;
  const face = foes[0];
  if (!face) return;
  const depth = dot(face, forward);
  const buckets = new Map<number, { center: number; depth: number }>();
  for (const foe of foes) {
    const lateral = dot(foe, side), at = dot(foe, forward);
    if (at > depth + stride * 1.35 || Math.abs(lateral - lane) > width) continue;
    const reach = range + foe.stats.radius - .5;
    if (reach < radius + foe.stats.radius) continue;
    const stand = { x: foe.x - forward.x * reach, y: foe.y - forward.y * reach };
    if (!terrain.isFree(stand, radius) || !terrain.canAttack(stand, foe, false)) continue;
    const key = Math.round((lateral - lane) / stride);
    if (!buckets.has(key)) buckets.set(key, { center: lateral, depth: at });
  }
  if (!buckets.size) return;
  const stations: { center: number; depth: number }[] = [];
  for (const station of [...buckets.values()].sort((a, b) => a.center - b.center)) {
    if (station.center - (stations.at(-1)?.center ?? -Infinity) >= stride * .78) stations.push(station);
  }
  const left = stations[0].center - stride * .5, right = stations[stations.length - 1].center + stride * .5;
  const ranks = new Map<number, number>();
  for (let row = 1; row <= ranksWanted; row++) {
    for (const { center, depth } of stations) {
      let best: Soldier | undefined, cost = Infinity;
      for (const unit of units) {
        const x = dot(unit, side), y = dot(unit, forward);
        if (ranks.has(unit.id) || x < left - radius || x > right + radius ||
            Math.abs(x - center) > stride * 1.5 || y > depth + radius) continue;
        const nextCost = Math.abs(x - center) * .9 + Math.max(0, depth - y);
        if (nextCost < cost || nextCost === cost && unit.id < best!.id) { cost = nextCost; best = unit; }
      }
      if (best) ranks.set(best.id, row);
    }
  }
  return { left, right, ranks };
}

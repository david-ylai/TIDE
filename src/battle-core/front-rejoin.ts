import type { Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import { pressureLegClear } from "./frontage-pressure";

export interface RejoinRules {
  readonly searchRadii: number;
  readonly maxLegs: number;
  readonly detourSeconds: number;
}
export const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const directions = [0, 1, -1, 2, -2, 3, -3, 4];

/** The selected route advances toward a live fight, not a slot in its rear rank. */
export function rejoinRoute(unit: Soldier, index: SpatialIndex, terrain: BattleTerrain, rules: RejoinRules,
  accepts: (p: Point) => boolean, available: (p: Point) => boolean, soft: number) {
  const radius = unit.stats.radius, reach = radius * rules.searchRadii, stride = radius * 1.85;
  const other = unit.team === 0 ? 1 : 0;
  const foes = index.nearby(unit.x, unit.y, reach, other).filter(e => e.hp > 0 && gap(e, unit) <= reach)
    .sort((a, b) => gap(unit, a) - gap(unit, b) || a.id - b.id);
  const enemies = new Map(foes.map(e => [e.id, e]));
  const anchors = index.nearby(unit.x, unit.y, reach, unit.team).filter(a => a.id !== unit.id && a.hp > 0 && gap(a, unit) <= reach)
    .sort((a, b) => gap(unit, a) - gap(unit, b) || a.id - b.id)
    .map(a => ({ ally: a, foe: enemies.get(a.attackAt >= 0 ? a.attackTarget : a.target) }))
    .filter((p): p is { ally: Soldier; foe: Soldier } => !!p.foe &&
      gap(p.ally, p.foe) <= terrain.attackRange(p.ally) + p.foe.stats.radius && terrain.canAttack(p.ally, p.foe, false))
    .slice(0, 8);
  const contacts = new Map<number, Soldier>();
  for (const e of [...foes.slice(0, 6), ...anchors.map(a => a.foe)]) contacts.set(e.id, e);
  if (!contacts.size) return;
  const aims = [...contacts.values()].map(foe => ({ foe, start: gap(unit, foe) }));
  const nearest = aims.reduce((a, b) => a.start <= b.start ? a : b);
  const clear = (from: Point, to: Point, first: boolean) => accepts(to) && available(to) &&
    pressureLegClear(unit, from, to, terrain, index, soft, first);
  const heading = Math.atan2(nearest.foe.y - unit.y, nearest.foe.x - unit.x);
  const measure = (point: Point) => aims.map(({ foe, start }) => {
    const distance = gap(point, foe);
    const attack = distance <= terrain.attackRange(unit) + foe.stats.radius && terrain.canAttack(point, foe, false);
    const alliedFront = anchors.some(a => a.foe === foe && gap(point, a.ally) + 2 < gap(unit, a.ally));
    return { foe, advance: start - distance, score: start - distance - (start - nearest.start) * .38 +
      (attack ? stride * 1.8 : 0) + (alliedFront ? stride * .22 : 0) };
  }).sort((a, b) => b.score - a.score || a.foe.id - b.foe.id)[0];
  type Route = { path: Point[]; foe: Soldier; score: number };
  let best: Route | undefined;
  let layer: Route[] = [{ path: [], foe: nearest.foe, score: 0 }];
  const visited = new Set<string>();
  for (let depth = 0; depth < rules.maxLegs && layer.length; depth++) {
    const next: Route[] = [];
    for (const route of layer) {
      const from = route.path.at(-1) ?? unit;
      for (const direction of directions) {
        const angle = heading + direction * Math.PI / 4;
        const to = { x: from.x + Math.cos(angle) * stride, y: from.y + Math.sin(angle) * stride };
        const key = `${Math.round((to.x - unit.x) / 3)}:${Math.round((to.y - unit.y) / 3)}`;
        if (visited.has(key) || !clear(from, to, depth === 0)) continue;
        visited.add(key);
        const value = measure(to);
        const choice = { path: [...route.path, to], foe: value.foe, score: value.score - stride * .18 * depth };
        next.push(choice);
        if (value.advance >= stride * .58 && (!best || choice.score > best.score)) best = choice;
      }
    }
    layer = next.sort((a, b) => b.score - a.score).slice(0, 5);
  }
  return best;
}

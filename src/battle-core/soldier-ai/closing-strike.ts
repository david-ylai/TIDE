import type { Point, Soldier } from "../domain";
import { angleDelta } from "../movement-policy";

// Keep the normal pursuit planner for isolated survivors and large fronts.
// A busy front allows a longer approach. Avoid diverting a run into pikes,
// moving cavalry or a lightly engaged infantry line.
export function closingRange(foes: readonly Soldier[], claims: (id: number) => number): number {
  if (foes.length < 4 || foes.length > 10) return 0;
  const kind = foes[0].kind;
  if (kind !== "archer" && kind !== "infantry") return 0;
  let engaged = 0;
  for (const foe of foes) if (claims(foe.id) > 0) engaged++;
  if (kind === "infantry" && engaged < 4) return 0;
  return engaged * 4 >= foes.length ? 10 : 5;
}

const offsets = [0, .52, -.52, 1, -1];

// Return a movement proposal only. Every candidate lies on the existing
// melee stop circle. The caller checks the full leg, including its endpoint.
export function closingStrike(unit: Soldier, foes: readonly Soldier[], radiusLimit: number, maxTurn: number,
  claims: (id: number) => number, available: (foe: Soldier) => boolean,
  approach: (foe: Soldier) => Point, clear: (p: Point) => boolean) {
  if (unit.kind !== "cavalry" || !unit.chargeSpent || !unit.chargeArmed || unit.attackAt >= 0) return;
  let best: { foe: Soldier; point: Point; score: number } | undefined;
  const r = unit.stats.radius;
  for (const foe of foes) {
    if (foe.hp <= 0 || foe.team === unit.team) continue;
    const dx = foe.x - unit.x, dy = foe.y - unit.y;
    const distance = Math.hypot(dx, dy);
    if (distance > radiusLimit * r) continue;
    const delta = angleDelta(Math.atan2(dx, -dy), unit.heading);
    if (Math.abs(delta) > maxTurn || !available(foe)) continue;
    const current = Number(unit.target === foe.id);
    const others = Math.max(0, claims(foe.id) - current);
    const score = distance + r * (Math.min(others, 3) + Math.abs(delta) - current);
    if (best && (score > best.score || (score === best.score && foe.id >= best.foe.id))) continue;

    const aim = approach(foe);
    const x = aim.x - foe.x, y = aim.y - foe.y;
    for (const offset of offsets) {
      const a = offset * (Math.sign(delta) || 1);
      const point = a === 0 ? aim : {
        x: foe.x + x * Math.cos(a) - y * Math.sin(a),
        y: foe.y + x * Math.sin(a) + y * Math.cos(a),
      };
      if (!clear(point)) continue;
      best = { foe, point, score };
      break;
    }
  }
  return best;
}

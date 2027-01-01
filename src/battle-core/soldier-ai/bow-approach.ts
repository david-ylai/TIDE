import type { Point, Soldier } from "../domain";

// Project the actual short step, including slot changes after a volley.
// Never grant a shot outside range. Movement checks the target again next tick.
export function bowCorrection(u: Soldier, trail: readonly Point[], dx: number, dy: number,
  candidate: () => Soldier | undefined, legal: (dx: number, dy: number) => boolean, holdOnLoss = false) {
  const r = u.stats.radius, stride = Math.hypot(dx, dy);
  let path = stride;
  for (let i = trail.length - 2; i >= 0; i--) {
    const p = trail[i], q = trail[i + 1];
    path += Math.hypot(p.x - q.x, p.y - q.y);
    if (path < 2.5 * r || Math.hypot(u.x + dx - p.x, u.y + dy - p.y) >= 1.5 * r) continue;
    const foe = candidate();
    // A lost target must not undo the fold check. Recheck as the short trail expires.
    if (!foe) return holdOnLoss ? { heading: Math.atan2(dx,-dy), travel: false } : undefined;
    const bearing = Math.atan2(foe.x - u.x, u.y - foe.y);
    for (const offset of [0, .45, -.45, .9, -.9]) {
      const heading = bearing + offset;
      const x = stride * Math.sin(heading), y = -stride * Math.cos(heading);
      if (Math.hypot(u.x + x - p.x, u.y + y - p.y) < 1.5 * r || !legal(x, y)) continue;
      return { heading, travel: Math.cos(heading - u.heading) >= 0 };
    }
    // If all approaches are blocked, re-evaluate from rest next tick.
    return { heading: bearing, travel: false };
  }
}

import type { Impact, Point, Soldier } from "./domain";
import type { SpatialIndex } from "./spatial-index";
import type { CombatEffectSource } from "./combat-effects";
import type { BattleRules } from "./rules";

export function createRunProjectiles(
  rules: BattleRules,
) {
  const { balance: B, modifiers: R } = rules;

  function piercingPath(
    source: Soldier,
    target: Soldier,
    effects: CombatEffectSource,
  ): Impact["projectilePath"] {
    const rule = effects.get("projectileRule", "pierce");
    if (!rule || source.team || source.hero) return undefined;
    const dx = target.x - source.x,
      dy = target.y - source.y;
    const d = Math.hypot(dx, dy) || 1;
    return {
      endX: source.x + (dx / d) * (d + R.piercingExtension),
      endY: source.y + (dy / d) * (d + R.piercingExtension),
      travelled: 0,
      hitIds: [],
      maxTargets: Math.min(R.projectileTargetsCap, rule.targets),
      secondaryMultiplier: rule.multiplier,
    };
  }
  function stepPiercing(
    impact: Impact,
    time: number,
    index: SpatialIndex,
    hit: (target: Soldier, multiplier: number) => void,
    clear?: (point: Point) => boolean,
  ): boolean {
    const path = impact.projectilePath!;
    const dx = path.endX - impact.originX,
      dy = path.endY - impact.originY,
      length = Math.hypot(dx, dy) || 1;
    let next = Math.min(
      length,
      Math.max(0, time - (impact.launchAt ?? impact.created)) * B.projectileSpeed,
    );
    const pointAt = (distance: number) => ({
      x: impact.originX + (dx / length) * distance,
      y: impact.originY + (dy / length) * distance,
    });
    const blocked = clear && !clear(pointAt(next));
    if (blocked) {
      let low = path.travelled,
        high = next;
      for (let i = 0; i < 12; i++) {
        const middle = (low + high) / 2;
        if (clear(pointAt(middle))) low = middle;
        else high = middle;
      }
      next = low;
    }
    const middle = (path.travelled + next) / 2;
    const radius = (next - path.travelled) / 2;
    const candidates = index
      .nearby(
        impact.originX + (dx / length) * middle,
        impact.originY + (dy / length) * middle,
        radius,
        impact.team === 0 ? 1 : 0,
      )
      .flatMap((u) => {
        if (u.hp <= 0 || path.hitIds.includes(u.id)) return [];
        const ux = u.x - impact.originX,
          uy = u.y - impact.originY;
        const projection = (ux * dx + uy * dy) / length;
        const perpendicular = Math.abs(ux * dy - uy * dx) / length;
        const offset = Math.sqrt(
          Math.max(0, u.stats.radius ** 2 - perpendicular ** 2),
        );
        const entry = projection - offset,
          exit = projection + offset;
        return perpendicular <= u.stats.radius &&
          exit >= path.travelled &&
          entry <= next
          ? [{ u, entry }]
          : [];
      })
      .sort((a, b) => a.entry - b.entry || a.u.id - b.u.id);
    for (const { u } of candidates) {
      hit(u, path.hitIds.length ? path.secondaryMultiplier : 1);
      path.hitIds.push(u.id);
      if (path.hitIds.length >= path.maxTargets) break;
    }
    path.travelled = next;
    return (
      Boolean(blocked) || next >= length || path.hitIds.length >= path.maxTargets
    );
  }

  return { piercingPath, stepPiercing };
}

import type { BattleEngine } from "../battle/engine";
import { planHeroSkill, skillStatus } from "../battle/hero-skills";

/** A current opportunity, not a promise that enemies survive the windup. */
export function skillOpportunity(b: BattleEngine): {
  targets: number;
  label: string;
} {
  if (b.hero.hp <= 0) return { targets: 0, label: "英雄負傷" };
  if (b.time < b.combat.skillReadyAt)
    return { targets: 0, label: "技能冷卻中" };
  if (skillStatus(b.hero, b.combat.skillReadyAt, b.time) === "controlled")
    return { targets: 0, label: "英雄受控，暫時無法施放" };
  const aims = planHeroSkill(b.hero, b.setup.hero, b.time, b.index, b.terrain),
    ids = new Set<number>();
  for (const aim of aims) {
    if (aim.radius === 0) {
      ids.add(aim.target);
      continue;
    }
    for (const u of b.index.nearby(aim.x, aim.y, aim.radius, 1))
      if (
        u.hp > 0 &&
        Math.hypot(u.x - aim.x, u.y - aim.y) <= aim.radius &&
        b.terrain.canAttack(b.hero, u, b.setup.hero !== "warrior")
      )
        ids.add(u.id);
  }
  return {
    targets: ids.size,
    label:
      ids.size >= 3
        ? `敵軍密集 · 範圍內 ${ids.size} 人`
        : ids.size
          ? `範圍內 ${ids.size} 人 · 敵軍尚未密集`
          : "等待接戰",
  };
}

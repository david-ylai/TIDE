import { heroSkills, skillTargeting as T } from "../data/hero-skills";
import { expeditionBalance as B } from "../data/balance";
import type { HeroKind, Impact, Soldier, SkillStatus } from "../model";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import { isControlled } from "./charge";

export function skillStatus(
  hero: Soldier,
  readyAt: number,
  time: number,
): SkillStatus | null {
  if (hero.hp <= 0) return "wounded";
  if (isControlled(hero, time)) return "controlled";
  if (time < readyAt) return "cooldown";
  return null;
}
export function planHeroSkill(
  hero: Soldier,
  kind: HeroKind,
  time: number,
  index: SpatialIndex,
  terrain: BattleTerrain,
): Omit<Impact, "id" | "sessionId" | "createdTick" | "dueTick" | "castId">[] {
  const rule = heroSkills[kind];
  const team = hero.team === 0 ? 1 : 0;
  const reach =
    kind === "warrior" ? rule.reach : terrain.attackRange(hero, rule.reach);
  const enemies = index
    .nearby(hero.x, hero.y, reach, team)
    .filter(
      (u) =>
        u.hp > 0 &&
        Math.hypot(u.x - hero.x, u.y - hero.y) <= reach &&
        terrain.canAttack(hero, u, kind !== "warrior"),
    )
    .sort((a, b) => a.id - b.id);
  if (!enemies.length) return [];
  let target = enemies[0],
    best = -1;
  const stride = Math.max(1, Math.ceil(enemies.length / T.candidates));
  for (let i = 0; kind !== "warrior" && i < enemies.length; i += stride) {
    const candidate = enemies[i];
    let score = 0;
    for (const u of index.nearby(candidate.x, candidate.y, rule.radius, team)) {
      if (
        u.hp <= 0 ||
        Math.hypot(u.x - candidate.x, u.y - candidate.y) > rule.radius ||
        Math.hypot(u.x - hero.x, u.y - hero.y) > reach
      )
        continue;
      score +=
        1 +
        (kind === "ranger" && u.kind === "archer" ? T.rangedWeight : 0) +
        (kind === "ranger" ? (1 - u.hp / u.stats.hp) * T.woundedWeight : 0);
    }
    if (score > best) {
      target = candidate;
      best = score;
    }
  }
  const center = kind === "warrior" ? hero : target;
  const victims = enemies
    .filter((u) => Math.hypot(u.x - center.x, u.y - center.y) <= rule.radius)
    .sort(
      (a, b) =>
        (kind === "ranger"
          ? Number(b.kind === "archer") - Number(a.kind === "archer")
          : 0) ||
        Math.hypot(a.x - center.x, a.y - center.y) -
          Math.hypot(b.x - center.x, b.y - center.y) ||
        a.id - b.id,
    );
  const aims = kind === "ranger" ? victims.slice(0, rule.arrows) : [target];
  return aims.map((aim, i) => {
    const launchAt = time + rule.windup + i * T.arrowSpacing;
    return {
      source: hero.id,
      target: aim.id,
      x: kind === "warrior" ? hero.x : aim.x,
      y: kind === "warrior" ? hero.y : aim.y,
      originX: hero.x,
      originY: hero.y,
      damage: rule.damage,
      radius: kind === "ranger" ? 0 : rule.radius,
      telegraphRadius: rule.radius,
      created: time,
      launchAt,
      at:
        launchAt +
        rule.delay +
        (kind === "ranger"
          ? Math.hypot(aim.x - hero.x, aim.y - hero.y) / B.projectileSpeed
          : 0),
      kind:
        kind === "warrior" ? "slash" : kind === "ranger" ? "volley" : "spell",
      team: hero.team,
      skill: kind,
      maxTargets: rule.targets,
      knockback: rule.knockback,
      controlSeconds: rule.control,
    };
  });
}

import { expeditionBalance as B } from "./balance";
import type { HeroKind } from "../model";

export const heroSkills = {
  warrior: {
    radius: 62,
    reach: 62,
    damage: 52,
    windup: 0.4,
    delay: 0,
    cooldown: B.heroSkillCooldown,
    knockback: 12,
    control: 0,
    targets: 12,
    arrows: 0,
  },
  ranger: {
    radius: 65,
    reach: B.heroSkillReach,
    damage: 38,
    windup: 0.3,
    delay: 0,
    cooldown: B.heroSkillCooldown,
    knockback: 2,
    control: 0,
    targets: 6,
    arrows: 6,
  },
  mage: {
    radius: 60,
    reach: 320,
    damage: 48,
    windup: 0.25,
    delay: 0.55,
    cooldown: B.heroSkillCooldown,
    knockback: 2,
    control: 0.2,
    targets: 16,
    arrows: 0,
  },
} satisfies Record<
  HeroKind,
  {
    radius: number;
    reach: number;
    damage: number;
    windup: number;
    delay: number;
    cooldown: number;
    knockback: number;
    control: number;
    targets: number;
    arrows: number;
  }
>;
export const skillTargeting = {
  candidates: 24,
  rangedWeight: 2,
  woundedWeight: 0.5,
  arrowSpacing: 0.035,
} as const;

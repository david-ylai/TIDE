import type { Impact, Soldier } from "./domain";
import type { CombatEffectSource } from "./combat-effects";
import type { BattleTerrain } from "./terrain";
import type { SpatialIndex } from "./spatial-index";
import type { createCharge } from "./charge";
import type { BattleRules } from "./rules";

export function createRunTactics(
  rules: BattleRules,
  charge: ReturnType<typeof createCharge>,
) {
  const { modifiers: R, charge: chargeRules } = rules;
  const { isControlled } = charge;

  function braceExtension(u: Soldier, effects: CombatEffectSource): number {
    const rule = effects.get("braceRule", "steady");
    return u.team === 0 && !u.hero && rule
      ? Math.min(R.frontalBraceExtensionCap, rule.amount)
      : 0;
  }
  function chargeOptions(
    u: Soldier,
    effects: CombatEffectSource,
  ): { radius: number; targets: number } | undefined {
    const rule = effects.get("chargeRule", "breakthrough");
    if (!rule || u.team || u.hero) return undefined;
    return {
      radius: Math.min(R.chargeRadiusCap, chargeRules.splashReach + rule.radius),
      targets: Math.min(
        R.chargeTargetsCap,
        chargeRules.maxTargets + rule.targets,
      ),
    };
  }
  function reformRider(
    u: Soldier,
    time: number,
    effects: CombatEffectSource,
    terrain: BattleTerrain,
  ): boolean {
    const rule = effects.get("chargeRule", "reform");
    if (!rule || u.team || u.hero || u.hp <= 0) return false;
    const destination = terrain.slot(
      {
        x: u.x - Math.sin(u.heading) * rule.distance,
        y: u.y + Math.cos(u.heading) * rule.distance,
      },
      u.stats.radius,
    );
    u.recharge = {
      ...destination,
      until: time,
      expires: time + rule.seconds + R.reformTimeout,
      restSeconds: rule.seconds,
    };
    u.attackAt = -1;
    return true;
  }
  function skillDamageMultiplier(
    impact: Impact,
    target: Soldier,
    time: number,
    effects: CombatEffectSource,
    index: SpatialIndex,
  ): number {
    const rule = effects.get("skillRule", "hunt");
    if (!rule || impact.team || impact.skill !== "ranger") return 1;
    const close = index
      .nearby(target.x, target.y, target.stats.range, 0)
      .some(
        (u) =>
          u.hp > 0 &&
          u.kind !== "archer" &&
          Math.hypot(u.x - target.x, u.y - target.y) <=
            target.stats.range + u.stats.radius,
      );
    return target.movementIntent === "engaging" ||
      isControlled(target, time) ||
      close
      ? 1 + rule.multiplier
      : 1;
  }

  return { braceExtension, chargeOptions, reformRider, skillDamageMultiplier };
}

import type { Soldier } from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { SpatialIndex } from "./spatial-index";
import type { CombatEffectSource } from "./combat-effects";
import type { BattleRules } from "./rules";

export function createRunGuards(
  rules: BattleRules,
) {
  const { modifiers: R } = rules;

  class RunGuards {
    private cursor = 0;
    private readonly aura = new Map<number, { at: number; reduction: number }>();
    private readonly holds = new Map<
      number,
      { x: number; y: number; since: number }
    >();
    private readonly protection = new Map<
      number,
      { until: number; reduction: number }
    >();
    queriesLastTick = 0;
    constructor(
      private readonly effects: CombatEffectSource,
      private readonly store: SoldierStore,
      private readonly index: SpatialIndex,
    ) {}
    tick(time: number): void {
      const shield = this.effects.get("auraRule", "shield");
      const combined = this.effects.get("auraRule", "combined");
      const hold = this.effects.get("holdRule");
      this.queriesLastTick = 0;
      if (hold)
        for (const u of this.store.units) {
          if (u.team || u.hero || u.kind !== "infantry" || u.hp <= 0) continue;
          const record = this.holds.get(u.id);
          if (
            !record ||
            u.moving ||
            Math.hypot(u.x - record.x, u.y - record.y) > hold.movementTolerance
          )
            this.holds.set(u.id, { x: u.x, y: u.y, since: time });
        }
      if (!shield && !combined) return;
      const units = this.store.units;
      let inspected = 0;
      while (
        inspected++ < units.length &&
        this.queriesLastTick < R.auraQueriesPerTick
      ) {
        const u = units[this.cursor++ % units.length];
        if (
          u.team ||
          u.hp <= 0 ||
          time - (this.aura.get(u.id)?.at ?? -Infinity) < R.auraRefreshSeconds
        )
          continue;
        this.queriesLastTick++;
        const radius = Math.max(shield?.radius ?? 0, combined?.radius ?? 0);
        const neighbors = this.index
          .nearby(u.x, u.y, radius, 0)
          .filter(
            (v) =>
              v.id !== u.id &&
              v.hp > 0 &&
              !v.hero &&
              Math.hypot(v.x - u.x, v.y - u.y) <= radius,
          )
          .slice(0, R.auraNeighbors);
        let reduction = 0;
        if (
          shield &&
          neighbors.some(
            (v) =>
              v.kind === "infantry" &&
              Math.hypot(v.x - u.x, v.y - u.y) <= shield.radius,
          )
        )
          reduction += Math.min(shield.cap, shield.reduction * shield.stacks);
        if (
          combined &&
          !u.hero &&
          u.kind === "infantry" &&
          neighbors.some((v) => v.kind === "spearman") &&
          neighbors.some((v) => v.kind === "archer")
        )
          reduction += Math.min(
            combined.cap,
            combined.reduction * combined.stacks,
          );
        this.aura.set(u.id, { at: time, reduction });
      }
    }
    reduction(u: Soldier, time: number): number {
      if (u.team) return 0;
      const aura = this.aura.get(u.id);
      const guard = this.protection.get(u.id);
      return Math.min(
        R.damageReductionCap,
        (aura && time - aura.at <= R.auraRefreshSeconds * 2
          ? aura.reduction
          : 0) + (guard && time < guard.until ? guard.reduction : 0),
      );
    }
    heldStrike(u: Soldier, time: number): number {
      const rule = this.effects.get("holdRule");
      const record = this.holds.get(u.id);
      if (
        !rule ||
        u.team ||
        u.hero ||
        u.kind !== "infantry" ||
        !record ||
        time - record.since < rule.seconds ||
        u.moving
      )
        return 1;
      this.resetHold(u.id);
      return Math.min(R.holdMultiplierCap, 1 + rule.multiplier * rule.stacks);
    }
    resetHold(id: number): void {
      this.holds.delete(id);
    }
    guard(hero: Soldier, time: number): void {
      const rule = this.effects.get("skillRule", "guard");
      if (!rule || hero.heroKind !== rule.hero) return;
      for (const u of this.index.nearby(hero.x, hero.y, rule.radius, hero.team)) {
        if (u.hp > 0 && Math.hypot(u.x - hero.x, u.y - hero.y) <= rule.radius)
          this.protection.set(u.id, {
            until: time + rule.seconds,
            reduction: rule.multiplier,
          });
      }
    }
  }

  return { RunGuards };
}

export type RunGuards = InstanceType<ReturnType<typeof createRunGuards>["RunGuards"]>;

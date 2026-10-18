import { rewardRules as R } from "../data/run-upgrades";
import { allRunUpgrades as runUpgrades } from "../data/basic-upgrades";
import type { RunUpgradeEffect, RunUpgradeStacks } from "../run-upgrade-model";
import type { HeroKind, UnitKind, UnitStats } from "../model";
type ResolvedEffect<T extends RunUpgradeEffect["type"]> = Extract<
  RunUpgradeEffect,
  { type: T }
> & { stacks: number; upgradeId: string };

export class RunEffects {
  private readonly effects: (RunUpgradeEffect & {
    stacks: number;
    upgradeId: string;
  })[];
  constructor(stacks: Readonly<RunUpgradeStacks> = {}) {
    this.effects = runUpgrades.flatMap((d) => {
      const count = stacks[d.id] ?? 0;
      if (!Number.isInteger(count) || count < 0 || count > d.maxStacks)
        throw new Error("Invalid battle upgrade");
      return count
        ? d.effects.map((e) => ({ ...e, stacks: count, upgradeId: d.id }))
        : [];
    });
    if (Object.keys(stacks).some((id) => !runUpgrades.some((d) => d.id === id)))
      throw new Error("Unknown battle upgrade");
  }
  get<T extends RunUpgradeEffect["type"]>(
    type: T,
    rule?: string,
  ): ResolvedEffect<T> | undefined {
    return this.effects.find(
      (e) =>
        e.type === type &&
        (rule === undefined || ("rule" in e && e.rule === rule)),
    ) as ResolvedEffect<T> | undefined;
  }
  stats(base: UnitStats, kind: UnitKind, hero?: HeroKind): UnitStats {
    const stats = { ...base };
    for (const e of this.effects) {
      if (
        e.type !== "statModifier" ||
        (e.target !== "army" && e.target !== (hero ?? kind))
      )
        continue;
      const bonus = Math.min(e.cap, e.add * e.stacks);
      stats[e.stat] =
        e.stat === "armor"
          ? Math.min(R.armorCap, base.armor + bonus)
          : base[e.stat] * (1 + bonus);
    }
    return stats;
  }
}

import type { BattleSetup, BattleResult } from "../model";
import type { Regiment } from "../regiment-model";
import type { SoldierStore } from "./soldier-store";
import { regimentLevels as levels } from "../data/regiment-levels";

/** Owns runtime progression. Campaign state is committed once with the battle result. */
export class RegimentGrowth {
  readonly regiments: Regiment[];
  private readonly owners = new Map<number, Regiment>();
  private readonly initial = new Map<
    string,
    { level: number; kills: number }
  >();
  private readonly casualties = new Map<string, number>();
  constructor(
    setup: BattleSetup,
    private readonly store: SoldierStore,
  ) {
    this.regiments = structuredClone(setup.regiments ?? []) as Regiment[];
    for (const g of this.regiments) {
      this.initial.set(g.regimentId, { level: g.level, kills: g.killCount });
      this.owners.set(g.leaderId, g);
      for (const id of g.memberSoldierIds) this.owners.set(id, g);
    }
    store.observeHealth((change) => {
      if (!change.killed || change.unit.hero) return;
      if (change.unit.team === 0) {
        if (change.unit.leader) return;
        const g = this.owners.get(change.unit.rosterId);
        if (g)
          this.casualties.set(
            g.regimentId,
            (this.casualties.get(g.regimentId) ?? 0) + 1,
          );
        return;
      }
      const source =
        change.sourceId === null ? undefined : store.get(change.sourceId);
      if (!source || source.team !== 0 || source.hero) return;
      const g = this.owners.get(source.rosterId);
      if (!g) return;
      g.killCount++;
      const old = g.level;
      while (
        g.level < 3 &&
        g.killCount >= levels[g.level as 1 | 2].nextLevelKills
      )
        g.level++;
      if (old === g.level) return;
      const from = levels[old as 1 | 2 | 3],
        to = levels[g.level as 1 | 2 | 3];
      for (const u of store.units) {
        if (u.team !== 0 || u.hero || this.owners.get(u.rosterId) !== g)
          continue;
        const ratio =
          (1 + setup.bonuses.health + to.hpBonus) /
          (1 + setup.bonuses.health + from.hpBonus);
        u.stats.hp *= ratio;
        u.hp *= ratio;
        u.stats.damage *=
          (1 + setup.bonuses.damage + to.damageBonus) /
          (1 + setup.bonuses.damage + from.damageBonus);
        u.visualTier = g.level;
      }
    });
  }
  snapshot(): NonNullable<BattleResult["regimentProgress"]> {
    return this.regiments.map((g) => ({
      regimentId: g.regimentId,
      level: g.level,
      killCount: g.killCount,
      kills: g.killCount - this.initial.get(g.regimentId)!.kills,
      fromLevel: this.initial.get(g.regimentId)!.level,
      casualties: this.casualties.get(g.regimentId) ?? 0,
      deployedMembers: g.memberSoldierIds.length,
      leaderDied: this.store.units.some(
        (u) => u.leader && u.rosterId === g.leaderId && u.hp <= 0,
      ),
    }));
  }
}

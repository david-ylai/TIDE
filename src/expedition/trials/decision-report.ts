import type { BattleEngine } from "../battle/engine";
import { TrialTelemetry } from "./telemetry";

export interface DecisionReport {
  round: number;
  label: string;
  victory: boolean;
  kills: number;
  casualties: number;
  recovered: number;
  seconds: number;
  cavalryHits: number;
  bracedStops: number;
  gapsFilled: number;
  skillHits: number;
  skillDamage: number;
  protectedHits: number;
  reforms: number;
  spentGold: number;
  stories: string[];
}
export class DecisionBattleReport {
  readonly telemetry = new TrialTelemetry();
  private protectedHits = 0;
  private reforms = 0;
  private recharging = new Set<number>();
  private sides = new Map<number, string>();
  private raiders = new Set<string>();
  constructor(private readonly battle: BattleEngine) {
    this.telemetry.attach(battle);
    for (const u of battle.store.units)
      if (u.team === 0 && u.kind === "cavalry")
        this.sides.set(
          u.id,
          u.x < battle.terrain.world.width / 2 ? "左翼" : "右翼",
        );
    battle.events.subscribe((e) => {
      if (e.type !== "damage" || !e.observation) return;
      this.telemetry.observeDamage(e.observation);
      const { source, target } = e.observation;
      if (
        source.team === 0 &&
        source.kind === "cavalry" &&
        target.team === 1 &&
        target.kind === "archer"
      )
        this.raiders.add(this.sides.get(source.id) ?? "側翼");
      if (
        battle.setup.runUpgrades?.["shield-cover"] &&
        target.team === 0 &&
        battle.combat.guards.reduction(
          battle.store.require(target.id),
          battle.time,
        ) > 0
      )
        this.protectedHits++;
    });
  }
  sample(): void {
    this.telemetry.sample();
    for (const u of this.battle.store.units)
      if (u.team === 0 && u.kind === "cavalry") {
        if (u.recharge && !this.recharging.has(u.id)) this.reforms++;
        if (u.recharge) this.recharging.add(u.id);
        else this.recharging.delete(u.id);
      }
  }
  finish(
    round: number,
    label: string,
    spentGold: number,
    recovered: number,
  ): DecisionReport {
    const b = this.battle,
      m = this.telemetry.snapshot(),
      s = b.statistics.skills;
    const stories: string[] = [];
    if (this.raiders.size)
      stories.push(
        `${[...this.raiders].join("、")}騎兵打進弓兵後排，${m.cavalryHittingArchers} 名騎兵造成實際傷害。`,
      );
    else if (b.store.units.some((u) => u.team === 0 && u.kind === "cavalry"))
      stories.push("騎兵未打到弓兵後排；下次可調整側翼部署。");
    if (b.statistics.cavalry[1].bracedStops)
      stories.push(
        `敵方正面衝鋒遭架槍攔截 ${b.statistics.cavalry[1].bracedStops} 次。`,
      );
    if (m.gaps.filled) stories.push(`後排補上 ${m.gaps.filled} 處前線破口。`);
    if (stories.length < 2)
      stories.push(
        s.hits
          ? `英雄技能命中 ${s.hits} 人次，擊敗 ${s.kills} 名敵軍。`
          : "英雄技能尚未命中；可比較接戰後的施放時機。",
      );
    return {
      round,
      label,
      victory: !!b.result?.victory,
      kills: b.result?.kills ?? 0,
      casualties: b.result?.casualties ?? 0,
      recovered,
      seconds: b.time,
      cavalryHits: m.cavalryHittingArchers,
      bracedStops: b.statistics.cavalry[1].bracedStops,
      gapsFilled: m.gaps.filled,
      skillHits: s.hits,
      skillDamage: s.damage,
      protectedHits: this.protectedHits,
      reforms: this.reforms,
      spentGold,
      stories: stories.slice(0, 2),
    };
  }
}

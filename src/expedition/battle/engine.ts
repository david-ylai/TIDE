import type {
  BattleResult,
  BattleSetup,
  FormationId,
  SkillStatus,
} from "../model";
import { deploy } from "./deployment";
import type { DamageObserver } from "./observation";
import { observeDamageFacts } from "./events";
import { battleResult } from "./lifecycle";
import { formations } from "../data/formations";
import { RunEffects } from "./run-effects";
import { RegimentGrowth } from "./regiment-growth";
import { BattleSimulation } from "./simulation";
import { expeditionKernel } from "./expedition-kernel";

/** V3 compatibility entry: the campaign keeps its own hero, growth and settlement rules. */
export class BattleEngine extends BattleSimulation<
  ReturnType<typeof deploy>,
  BattleResult
> {
  readonly growth: RegimentGrowth;

  get hero() {
    return this.deployment.hero;
  }

  constructor(
    readonly setup: BattleSetup,
    observeDamage?: DamageObserver,
  ) {
    super(
      setup,
      (store) => deploy(setup, store),
      { kernel: expeditionKernel },
      { effects: new RunEffects(setup.runUpgrades) },
    );
    if (observeDamage) this.events.subscribe(observeDamageFacts(observeDamage));
    this.growth = new RegimentGrowth(setup, this.store);
  }

  protected resolveResult(): BattleResult | null {
    const result = battleResult(this.store, this.time);
    if (result && this.setup.regiments)
      result.regimentProgress = this.growth.snapshot();
    return result;
  }

  useSkill(): boolean {
    return this.requestSkill() === "cast";
  }
  requestSkill(): SkillStatus {
    return this.result
      ? "finished"
      : this.combat.requestSkill(this.hero, this.time);
  }
  setFormation(id: FormationId): boolean {
    if (this.result || !Object.hasOwn(formations, id)) return false;
    this.formation.change(id);
    return true;
  }
}

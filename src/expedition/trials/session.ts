import { BattleClock } from "../app/battle-clock";
import { BattleEngine } from "../battle/engine";
import { heroes } from "../data/balance";
import type { HeroKind } from "../model";
import { trialSetup, trialBudget, type TrialOptions } from "./setup";
import type { SkillStatus } from "../model";
import type { ShowcaseLoadout } from "../data/showcase-trials";
import { TrialTelemetry } from "./telemetry";

export type TrialAction =
  | { type: "choose"; id: "A" | "B" | "C" }
  | { type: "hero"; hero: HeroKind }
  | { type: "loadout"; loadout: ShowcaseLoadout }
  | { type: "pause" | "speed" | "replay" | "menu" | "skill" };

// Ephemeral battle lifecycle only: deliberately no storage or campaign dependencies.
export class TrialSession {
  readonly clock = new BattleClock();
  engine: BattleEngine | null = null;
  telemetry: TrialTelemetry | null = null;
  paused = false;
  feedback: SkillStatus | null = null;
  readonly actions: { tick: number; type: "skill"; accepted: boolean }[] = [];
  tick = 0;
  constructor(readonly options: TrialOptions) {
    if (options.trialId) this.begin(options.trialId);
  }
  dispatch(action: TrialAction): void {
    if (action.type === "choose") this.begin(action.id);
    else if (action.type === "hero" && !this.engine)
      this.options.hero = action.hero;
    else if (action.type === "loadout" && !this.engine && this.options.showcase)
      this.options.loadout = action.loadout;
    else if (action.type === "menu") {
      this.engine = null;
      this.telemetry = null;
      this.options.trialId = null;
      this.clock.reset(true);
      this.paused = false;
    } else if (action.type === "replay" && this.options.trialId)
      this.begin(this.options.trialId);
    else if (action.type === "pause" && !this.engine?.result) {
      this.paused = !this.paused;
      this.clock.reset();
    } else if (action.type === "speed") this.clock.cycleSpeed();
    else if (action.type === "skill" && this.engine) {
      this.feedback = this.paused ? "paused" : this.engine.requestSkill();
      this.actions.push({
        tick: this.tick,
        type: "skill",
        accepted: this.feedback === "cast",
      });
    }
  }
  private begin(id: "A" | "B" | "C"): void {
    this.options.trialId = id;
    this.telemetry = new TrialTelemetry();
    this.engine = new BattleEngine(
      trialSetup(id, this.options.hero, this.options.seed, this.options),
      this.telemetry.observeDamage,
    );
    this.telemetry.attach(this.engine);
    this.tick = 0;
    this.actions.length = 0;
    this.feedback = null;
    this.paused = false;
    this.clock.reset(true);
  }
  step(): boolean {
    if (!this.engine || this.paused || this.engine.result) return false;
    this.engine.step();
    this.tick++;
    this.telemetry!.sample();
    return !this.engine.result;
  }
  advance(elapsed: number): void {
    if (this.engine && !this.paused && !this.engine.result)
      this.clock.advance(elapsed, () => this.step());
  }
  snapshot() {
    const battle = this.engine;
    return {
      options: { ...this.options },
      tick: this.tick,
      paused: this.paused,
      speed: this.clock.speed,
      result: battle?.result
        ? { ...battle.result, deadRosterIds: [...battle.result.deadRosterIds] }
        : null,
      living: battle ? [...battle.store.alive] : null,
      hero: battle
        ? {
            name: heroes[this.options.hero].name,
            hp: battle.hero.hp,
            maxHp: battle.hero.stats.hp,
          }
        : null,
      actions: this.actions.map((a) => ({ ...a })),
      ...(this.options.showcase ? { budget: trialBudget(this.options) } : {}),
      skills: battle
        ? {
            ...battle.statistics.skills,
            last: battle.statistics.skills.last
              ? { ...battle.statistics.skills.last }
              : null,
          }
        : null,
      metrics: this.telemetry?.snapshot() ?? null,
    };
  }
}

import type { GameplayEvent } from "../../battle-core/events";
import { ArmyBattle } from "./army-battle";
import { parseBattleScenario, scenarioSetup, type ScenarioAction, type ScenarioCommand } from "./scenario";

/** Shared debug-scene runner. Only ArmyBattle runs movement, combat and settlement. */
export class ScenarioBattle {
  readonly battle: ArmyBattle;
  private readonly commands: readonly ScenarioCommand[];
  private readonly eventCounts: Partial<Record<GameplayEvent["type"], number>> = {};
  private nextCommand = 0;
  private rejected = 0;

  constructor(input: unknown) {
    const scenario = parseBattleScenario(input);
    this.commands = scenario.commands ?? [];
    this.battle = new ArmyBattle(scenarioSetup(scenario));
    this.battle.events.subscribe(({ type }) => {
      this.eventCounts[type] = (this.eventCounts[type] ?? 0) + 1;
    });
  }

  dispatch(action: ScenarioAction): boolean {
    if (this.battle.result) return false;
    if (action.type === "skill") return this.battle.requestArmySkill(action);
    const army = this.battle.armies.find(a => a.id === action.armyId);
    const officer = army?.formations.find(f => f.progress.id === action.formationId)?.officer;
    if (!officer || officer.hp <= 0) return false;
    return this.battle.store.hurt(officer, officer.hp, this.battle.time);
  }

  advance(): boolean {
    const { battle } = this;
    if (battle.result) return false;
    // A command at tick N is applied after tick N and before tick N+1.
    while (this.commands[this.nextCommand]?.tick === battle.tick) {
      if (!this.dispatch(this.commands[this.nextCommand++])) this.rejected++;
    }
    battle.step();
    return !battle.result;
  }

  summary() {
    const { battle: b } = this;
    return {
      status: b.result ? "settled" as const : "incomplete" as const,
      outcome: b.result,
      winnerArmyId: b.result?.winnerArmyId ?? null,
      reason: b.result?.reason ?? null,
      tick: b.tick, seconds: b.tick / b.hz, hz: b.hz,
      remainingPower: b.powers,
      armies: b.armies.map(a => ({
        id: a.id, alive: b.store.alive[a.side], dead: b.store.dead[a.side],
      })),
      events: { ...this.eventCounts },
      commands: { processed: this.nextCommand, rejected: this.rejected, pending: this.commands.length - this.nextCommand },
      configurationVersion: b.configuration.version,
      rulesVersion: b.configuration.rulesVersion,
      seed: b.seed,
      rngVersion: b.rngVersion,
    };
  }
}

import type { GameplayEvent } from "../../battle-core/events";
import { ArmyBattle } from "./army-battle";
import { parseBattleScenario, scenarioSetup, type BattleScenario, type ScenarioAction, type ScenarioCommand } from "./scenario";
import { sandboxConfiguration } from "../data/sandbox-configurations";
import { battleProgram, canonicalBattleData } from "./reproduction";

interface CommandAttempt {
  readonly command: ScenarioCommand;
  readonly source: "manual" | "scheduled";
  readonly order: number;
  readonly accepted: boolean;
}

/** Shared debug-scene runner. Only ArmyBattle runs movement, combat and settlement. */
export class ScenarioBattle {
  readonly battle: ArmyBattle;
  private readonly input: BattleScenario;
  private readonly commands: readonly ScenarioCommand[];
  private readonly attempts: CommandAttempt[] = [];
  private readonly unsubscribe: () => void;
  private disposed = false;
  lastTickMs?: number;
  private readonly eventCounts: Partial<Record<GameplayEvent["type"], number>> = {};
  private nextCommand = 0;
  private rejected = 0;

  constructor(input: unknown) {
    const scenario = parseBattleScenario(input);
    this.input = scenario;
    this.commands = scenario.commands ?? [];
    this.battle = new ArmyBattle(scenarioSetup(scenario));
    this.unsubscribe = this.battle.events.subscribe(({ type }) => {
      this.eventCounts[type] = (this.eventCounts[type] ?? 0) + 1;
    });
  }

  dispatch(action: ScenarioAction): boolean {
    return this.attempt(action, "manual");
  }

  private attempt(action: ScenarioAction, source: CommandAttempt["source"]): boolean {
    this.battle.events.assertWritable();
    if (this.disposed || !this.battle.acceptsCommands) return false;
    const command = structuredClone({ ...action, tick: this.battle.tick });
    const accepted = this.apply(command);
    this.attempts.push({ command, source, order: this.attempts.length + 1, accepted });
    if (!accepted) this.rejected++;
    if ("expectedAccepted" in command && command.expectedAccepted !== accepted)
      throw new Error(`Replay command acceptance mismatch at tick ${command.tick}`);
    return accepted;
  }

  private apply(action: ScenarioAction): boolean {
    if (action.type === "testBlockers") return this.battle.changeTestBlockers(action.obstacles);
    if (action.type === "skill") return this.battle.requestArmySkill(action);
    const army = this.battle.armies.find(a => a.id === action.armyId);
    const officer = army?.formations.find(f => f.progress.id === action.formationId)?.officer;
    if (!officer || officer.hp <= 0) return false;
    return this.battle.store.hurt(officer, officer.hp, this.battle.time);
  }

  advance(measure = false): boolean {
    const { battle } = this;
    battle.events.assertWritable();
    if (this.disposed || !battle.acceptsCommands) return false;
    this.applyCurrentCommands();
    const start = measure ? performance.now() : 0;
    battle.step();
    this.lastTickMs = measure ? performance.now() - start : undefined;
    return battle.acceptsCommands;
  }

  applyCurrentCommands(): number {
    this.battle.events.assertWritable();
    if (this.disposed || !this.battle.acceptsCommands) return 0;
    // A command at tick N is applied after tick N and before tick N+1.
    const before = this.nextCommand;
    while (this.commands[this.nextCommand]?.tick === this.battle.tick)
      this.attempt(this.commands[this.nextCommand++], "scheduled");
    return this.nextCommand - before;
  }

  dispose(): void {
    this.battle.events.assertWritable();
    this.unsubscribe();
    this.disposed = true;
  }

  replayRecord() {
    const { configurationVersion, rulesVersion } = this.input;
    return structuredClone({
      input: {
        ...this.input,
        commands: this.attempts.map(({ command, accepted }) => ({ ...command, expectedAccepted: accepted })),
      },
      attempts: this.attempts,
      pendingCommands: this.commands.slice(this.nextCommand),
      program: battleProgram,
      configurationContent: canonicalBattleData(this.battle.configuration),
      strategyVersion: sandboxConfiguration(configurationVersion, rulesVersion).strategyVersion,
      rngVersion: this.battle.rngVersion,
      observedTick: this.battle.tick,
      hz: this.battle.hz,
      summary: this.summary(),
    });
  }

  summary() {
    const { battle: b } = this;
    const outcome = b.fault ? null : b.result;
    return {
      status: b.fault ? "faulted" as const : outcome ? "settled" as const : "incomplete" as const,
      ...(b.fault ? { fault: b.fault } : {}),
      outcome,
      winnerArmyId: outcome?.winnerArmyId ?? null,
      reason: outcome?.reason ?? null,
      tick: b.tick, seconds: b.tick / b.hz, hz: b.hz,
      remainingPower: b.fault ? null : b.powers,
      armies: b.armies.map(a => ({
        id: a.id, alive: b.store.alive[a.side], dead: b.store.dead[a.side],
      })),
      events: { ...this.eventCounts },
      commands: { processed: this.attempts.length, rejected: this.rejected, pending: this.commands.length - this.nextCommand },
      configurationVersion: b.configuration.version,
      rulesVersion: b.configuration.rulesVersion,
      seed: b.seed,
      rngVersion: b.rngVersion,
    };
  }
}

import { BattleSimulation } from "../../battle-core/simulation";
import type { Rect } from "../../battle-core/domain";
import {
  defaultBattleConfiguration, idleArmyRuntime, snapshotBattleConfiguration,
} from "./runtime";
import { createBattleKernel } from "../../battle-core/kernel";
import { rngAlgorithmVersion, SeededRng } from "../../battle-core/seeded-rng";
import { deployArmies } from "./deployment";
import { createFormationRegroup } from "./formation-pace";
import { remainingPower, settleArmyBattle } from "./outcome";
import { validateScene } from "./validation";
import { ArmyTactics } from "../../battle-core/soldier-ai/soldier-ai";
import type {
  ArmyBattleSetup,
  ArmySkillOrder,
  BattleOutcome,
  BattlePolicies,
  ArmyBattleConfiguration,
} from "./contracts";

/** Match-level coordination only. Unit movement, damage and timing are shared with V3. */
export class ArmyBattle extends BattleSimulation<
  ReturnType<typeof deployArmies>,
  BattleOutcome
> {
  changeTestBlockers(obstacles: readonly Rect[]): boolean {
    this.events.assertWritable();
    return this.acceptsCommands && this.terrain.setTestBlockers(obstacles, this.store.units);
  }
  private readonly policies: BattlePolicies;
  readonly configuration: ArmyBattleConfiguration;
  private readonly rng: SeededRng;
  private nextArmyCastId = 0;
  readonly rngVersion = rngAlgorithmVersion;

  constructor(setup: ArmyBattleSetup) {
    const custom = setup.configuration && setup.configuration !== defaultBattleConfiguration;
    const configuration = custom && setup.configuration
      ? snapshotBattleConfiguration(setup.configuration)
      : defaultBattleConfiguration;
    const runtime = custom
      ? { kernel: createBattleKernel(configuration.rules) }
      : idleArmyRuntime;
    const rng = new SeededRng(setup.seed ?? 0);
    if (configuration.rules.frontline && setup.policies.remainingUnitPower)
      throw new Error("The frontline rules use HP-weighted base power; set base power through the unit profile");
    validateScene(setup.scene, configuration.rules);
    const { terrain, highlandId, world } = setup.scene;
    const scene = Object.freeze({
      terrain,
      highlandId,
      world: world ? Object.freeze({ ...world }) : undefined,
    });
    super(
      scene,
      (store, terrain) => deployArmies(setup, store, terrain, configuration, runtime.kernel),
      runtime,
      {
        createPlanner: (squads, { armies }) => {
          const groups = new Map(
            armies.flatMap((army) =>
              army.formations.map((f) => [f.officer.regimentId!, f] as const),
            ),
          );
          const hasOfficerCommand = (id: string) =>
            groups.get(id)?.commandMode === "officer";
          const { RegimentFormation } = runtime.kernel.regimentFormation;
          return (
            setup.policies.createPlanner?.(squads, hasOfficerCommand) ??
            new RegimentFormation(squads, configuration.rules.independentFormationCommand ? undefined : hasOfficerCommand,
              configuration.tactics ? new ArmyTactics(configuration.tactics) : undefined)
          );
        },
        opposingContactScale: configuration.rules.meleeContact?.enemyScale ?? configuration.rules.balance.softCollision,
        blockMeleeThroughObstacles: true,
        decisionIntervals: setup.decisionIntervals ?? configuration.decisionIntervals,
        detailedAttackFacts: true,
        keepObstacleExitBounded: configuration.movement?.keepObstacleExitBounded,
        traversal: configuration.movement?.traversal,
        marchPace: configuration.movement?.regroup
          ? createFormationRegroup(configuration.movement.regroup, configuration.rules.balance.localEngage)
          : undefined,
      },
    );
    this.policies = { ...setup.policies };
    this.configuration = configuration;
    this.rng = rng;
    if (this.policies.remainingUnitPower) void this.powers;
  }

  get seed(): number { return this.rng.seed; }

  get armies() {
    return this.deployment.armies;
  }

  get powers(): readonly [number, number] {
    return (
      this.result?.remainingPower ?? [
        remainingPower(this.armies[0], this.policies.remainingUnitPower),
        remainingPower(this.armies[1], this.policies.remainingUnitPower),
      ]
    );
  }

  protected resolveResult(): BattleOutcome | null {
    // Tick comparison reaches the cap exactly despite accumulation error in shared combat time.
    return settleArmyBattle(
      this.armies,
      this.store.alive,
      this.tick / this.hz,
      this.tick >= this.configuration.limits.battleSeconds * this.hz,
      this.policies,
    );
  }

  protected onSettled(result: BattleOutcome): void {
    this.combat.finish(this.time);
    this.events.publish({
      type: "battleSettled", reason: result.reason, resolution: result.resolution,
      winnerArmyId: result.winnerArmyId, remainingPower: result.remainingPower,
      amount: 0,
    }, this.time, null, null, { x: 0, y: 0 });
  }

  requestArmySkill(order: ArmySkillOrder): boolean {
    this.events.assertWritable();
    const skills = this.configuration.skills;
    if (!this.acceptsCommands || !skills || !Object.hasOwn(skills, order.skillId) ||
        (order.target && (!Number.isFinite(order.target.x) || !Number.isFinite(order.target.y))) ||
        !this.armies.some((army) => army.id === order.armyId))
      return false;
    const accepted = this.policies.requestArmySkill?.(order, this.view, {
      skill: skills[order.skillId],
      nextUint32: () => this.rng.nextUint32(),
    });
    if (!accepted) return false;
    const castId = ++this.nextArmyCastId;
    const fact = { armyId: order.armyId, skillId: order.skillId, castId, amount: 0 as const };
    this.events.publish({ type: "armySkillCast", ...fact }, this.time, null, null, order.target ?? { x: 0, y: 0 });
    for (const id of new Set(accepted.hitIds)) {
      const target = this.store.get(id);
      if (target)
        this.events.publish({ type: "armySkillHit", ...fact }, this.time, null, id, target);
    }
    return true;
  }
}

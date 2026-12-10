import { BattleSimulation } from "../../battle-core/simulation";
import { idleArmyRuntime } from "./runtime";
import {
  idleArmyRules as rules,
  prototypeOpposingContactScale,
} from "../data/foundation";
import { deployArmies } from "./deployment";
import { remainingPower, settleArmyBattle } from "./outcome";
import type {
  ArmyBattleSetup,
  ArmySkillOrder,
  BattleOutcome,
  BattlePolicies,
} from "./contracts";

/** Match-level coordination only. Unit movement, damage and timing are shared with V3. */
export class ArmyBattle extends BattleSimulation<
  ReturnType<typeof deployArmies>,
  BattleOutcome
> {
  private readonly policies: BattlePolicies;

  constructor(setup: ArmyBattleSetup) {
    const { terrain, highlandId, world } = setup.scene;
    const scene = Object.freeze({
      terrain,
      highlandId,
      world: world ? Object.freeze({ ...world }) : undefined,
    });
    super(
      scene,
      (store, terrain) => deployArmies(setup, store, terrain),
      idleArmyRuntime,
      {
        createPlanner: (squads, { armies }) => {
          const groups = new Map(
            armies.flatMap((army) =>
              army.formations.map((f) => [f.officer.regimentId!, f] as const),
            ),
          );
          const hasOfficerCommand = (id: string) =>
            groups.get(id)?.commandMode === "officer";
          const { RegimentFormation } = idleArmyRuntime.kernel.regimentFormation;
          return (
            setup.policies.createPlanner?.(squads, hasOfficerCommand) ??
            new RegimentFormation(squads, hasOfficerCommand)
          );
        },
        opposingContactScale: prototypeOpposingContactScale,
        blockMeleeThroughObstacles: true,
        decisionIntervals: setup.decisionIntervals,
      },
    );
    this.policies = { ...setup.policies };
  }

  get armies() {
    return this.deployment.armies;
  }

  get powers(): readonly [number, number] {
    return (
      this.result?.remainingPower ?? [
        remainingPower(this.armies[0]),
        remainingPower(this.armies[1]),
      ]
    );
  }

  protected resolveResult(): BattleOutcome | null {
    // Tick comparison reaches the cap exactly despite accumulation error in shared combat time.
    return settleArmyBattle(
      this.armies,
      this.store.alive,
      this.tick / this.hz,
      this.tick >= rules.battleSeconds * this.hz,
      this.policies,
    );
  }

  requestArmySkill(order: ArmySkillOrder): boolean {
    if (this.result || !this.armies.some((army) => army.id === order.armyId))
      return false;
    return this.policies.requestArmySkill?.(order, this.view) ?? false;
  }
}

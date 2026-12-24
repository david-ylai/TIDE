import type { MovementMark } from "../observation";
import { ArmyAllocation } from "./army-allocation";
import { GlobalPursuit } from "./global-pursuit";
import type { BattleRules } from "../rules";
import type { RegimentCommand } from "../regiment-formation";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import { Relief } from "./relief";
import { CavalryApproach } from "./cavalry-ai";
import { RegimentFlanks } from "./regiment-flanks";

// Create once per battle. Never cache these controllers on the shared kernel.
export function createSquadAI(rules: BattleRules) {
  const ai = rules.soldierAI;
  const allocation=ai?.armyAllocation ? new ArmyAllocation() : undefined;
  const pursuit = ai?.globalPursuit ? new GlobalPursuit(rules) : undefined;
  const relief = ai?.relief ? new Relief(rules) : undefined;
  const cavalry = rules.cavalryTrial ? new CavalryApproach(rules.cavalryTrial, ai?.intercept, ai?.integrated,
    ai?.movingIntercept, ai?.cavalryLanes, rules.balance.chargeRunup, ai?.battleRecovery, ai?.mountedRecovery, ai?.breakthrough, ai?.pikeInterception?rules:undefined) : undefined;
  const flanks = rules.regimentFlanks ? new RegimentFlanks(rules.dynamicFrontage?.continuousSupport,
    rules.meleeBehaviors) : undefined;

  function beforeOrders(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, time: number, index?: SpatialIndex, mark?:MovementMark) {
    if (!relief || !index) return;
    mark?.("relief");
    for (const c of commands.values()) {
      c.standby = false;
      c.chaseReserve?.clear();
      c.reliefTarget = undefined;
      if(allocation)c.chaseOwner=undefined;
    }
    relief.update(positions, commands, terrain, time, index);
    mark?.("allocation");
    allocation?.update(positions,commands,terrain,Math.round(time*rules.balance.hz));
  }

  function afterOrders(positions: readonly SquadPosition[], commands: ReadonlyMap<string, RegimentCommand>,
    terrain: BattleTerrain, time: number, dt: number, mark?:MovementMark) {
    mark?.("flanks");
    flanks?.update(positions, commands, terrain, time, ai?.flank);
    mark?.("mounted");
    cavalry?.update(positions, commands, terrain, time, dt, mark);
    mark?.("pursuit");
    if (relief) for (const c of commands.values()) if (c.standby) {
      c.waiting = true;
      c.destination = { ...c.center };
      c.flankManeuver = undefined;
    }
    pursuit?.update(positions, commands, terrain, time);
  }

  return { beforeOrders, afterOrders, hasFlanks: !!flanks, hasCavalry: !!cavalry };
}

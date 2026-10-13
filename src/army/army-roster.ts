import type { ArmyRoster, TroopTypeId } from "../app/game-types";

export const TROOP_TYPE_IDS: readonly TroopTypeId[] = ["swordsman", "phalanx", "archer"];

export function createArmyRoster(swordsman = 0, phalanx = 0, archer = 0): ArmyRoster {
  return { swordsman, phalanx, archer };
}

export function cloneArmyRoster(roster: ArmyRoster): ArmyRoster {
  return createArmyRoster(roster.swordsman, roster.phalanx, roster.archer);
}

export function countArmyRoster(roster: ArmyRoster): number {
  return TROOP_TYPE_IDS.reduce((total, troopTypeId) => total + roster[troopTypeId], 0);
}

export function addArmyRosters(left: ArmyRoster, right: ArmyRoster): ArmyRoster {
  return createArmyRoster(
    left.swordsman + right.swordsman,
    left.phalanx + right.phalanx,
    left.archer + right.archer
  );
}

export function subtractArmyRosters(left: ArmyRoster, right: ArmyRoster): ArmyRoster {
  return createArmyRoster(
    Math.max(0, left.swordsman - right.swordsman),
    Math.max(0, left.phalanx - right.phalanx),
    Math.max(0, left.archer - right.archer)
  );
}

export function isArmyRosterEmpty(roster: ArmyRoster): boolean {
  return countArmyRoster(roster) === 0;
}

import type { BattleSetup, RosterEntry } from "../model";
import type { Regiment } from "../regiment-model";
import { regimentRules as R } from "../data/regiments";

/** Runtime-only IDs are not persisted or mixed with the player's roster. */
export function enemyRegimentSetup(setup: BattleSetup): BattleSetup {
  const regiments: Regiment[] = [],
    roster: RosterEntry[] = [];
  let id = 0;
  for (const deployment of setup.enemies) {
    for (let offset = 0; offset < deployment.count; offset += R.maxMembers) {
      const regimentId = `enemy-regiment-${regiments.length}`;
      const leaderId = id++;
      const members = Array.from(
        { length: Math.min(R.maxMembers, deployment.count - offset) },
        () => id++,
      );
      regiments.push({
        regimentId,
        leaderId,
        kind: deployment.kind,
        name: regimentId,
        level: 1,
        killCount: 0,
        capacity: R.maxMembers,
        slotIndex: regiments.length,
        memberSoldierIds: members,
        investedGold: 0,
      });
      roster.push(
        ...members.map((id) => ({
          id,
          kind: deployment.kind,
          wounded: false,
          regimentId,
        })),
      );
    }
  }
  // Melee shelves lead; ranged regiments occupy their own rear shelves.
  regiments.sort(
    (a, b) => Number(a.kind === "archer") - Number(b.kind === "archer"),
  );
  return { ...setup, roster, regiments, runUpgrades: {} };
}

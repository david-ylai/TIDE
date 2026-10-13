import type {
  ArmyRoster,
  BattleResult,
  Side,
  TroopBattleResult,
  TroopBattleResultMap,
  TroopTypeId
} from "../src/app/game-types";
import { TROOP_TYPE_IDS } from "../src/army/army-roster";

export function createTestBattleResult(options: {
  battleId?: string;
  stageId?: string;
  victor?: Side;
  opening?: ArmyRoster;
  surviving?: ArmyRoster;
  gold?: number;
} = {}): BattleResult {
  const opening = options.opening ?? { swordsman: 24, phalanx: 0, archer: 0 };
  const surviving = options.surviving ?? { swordsman: 14, phalanx: 0, archer: 0 };
  const troopResults = Object.fromEntries(
    TROOP_TYPE_IDS.map(troopTypeId => [troopTypeId, troopResult(troopTypeId, opening, surviving)])
  ) as TroopBattleResultMap;
  const entries = Object.values(troopResults);
  const openingTotal = entries.reduce((sum, result) => sum + result.openingCount, 0);
  const survivingTotal = entries.reduce((sum, result) => sum + result.survivingCount, 0);
  const permanent = entries.reduce((sum, result) => sum + result.permanentDeaths, 0);
  const wounded = entries.reduce((sum, result) => sum + result.wounded, 0);
  const victor = options.victor ?? "player";
  return {
    battleId: options.battleId ?? "test-battle-1",
    stageId: options.stageId ?? "1-1",
    victor,
    elapsedTime: 42,
    finalizedAtTick: 840,
    statistics: {
      openingPlayerSoldiers: openingTotal,
      openingEnemySoldiers: 12,
      alivePlayerSoldiers: survivingTotal,
      aliveEnemySoldiers: victor === "player" ? 0 : 6,
      playerDeaths: openingTotal - survivingTotal,
      enemyDeaths: victor === "player" ? 12 : 6,
      permanentCasualties: permanent,
      wounded,
      recovered: wounded,
      goldEarned: options.gold ?? 30,
      damageDealt: 1200,
      rangedDamage: 240,
      heroDamage: 300,
      heroSkillUses: 2,
      heroDown: false
    },
    troopResults,
    hero: {
      heroId: "warrior",
      downed: false,
      hpRemaining: 170,
      damageDealt: 300,
      skillUses: 2
    }
  };
}

function troopResult(troopTypeId: TroopTypeId, opening: ArmyRoster, surviving: ArmyRoster): TroopBattleResult {
  const openingCount = opening[troopTypeId];
  const survivingCount = Math.max(0, Math.min(openingCount, surviving[troopTypeId]));
  const casualties = openingCount - survivingCount;
  const permanentDeaths = 0;
  const wounded = casualties;
  return {
    troopTypeId,
    openingCount,
    survivingCount,
    casualties,
    wounded,
    permanentDeaths,
    recoveredWounded: wounded,
    postBattleCount: openingCount
  };
}

import type { BattleState, BattleStatistics } from "../app/game-types";

export function createBattleStatistics(player: number, enemy: number): BattleStatistics {
  return {
    openingPlayerSoldiers: player,
    openingEnemySoldiers: enemy,
    alivePlayerSoldiers: player,
    aliveEnemySoldiers: enemy,
    playerDeaths: 0,
    enemyDeaths: 0,
    permanentCasualties: 0,
    wounded: 0,
    recovered: 0,
    goldEarned: 0,
    damageDealt: 0,
    rangedDamage: 0,
    heroDamage: 0,
    heroSkillUses: 0,
    heroDown: false
  };
}

export function isBattleOver(battle: BattleState): boolean {
  const playerSoldiersDown = battle.playerGroups.every(group => group.aliveCount <= 0);
  const playerForceDown = playerSoldiersDown && (!battle.hero || !battle.hero.alive);
  return playerForceDown || battle.enemyGroups.every(group => group.aliveCount <= 0);
}

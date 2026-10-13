import type {
  ArmyRoster,
  BattleResult,
  BattleState,
  CampaignState,
  Side,
  TroopTypeId
} from "../app/game-types";
import type { SoldierStore } from "../army/soldier-store";
import { countArmyRoster, TROOP_TYPE_IDS } from "../army/army-roster";

export type RenderedTroopCounts = Partial<Record<`${Side}:${TroopTypeId}`, number>>;

export interface RenderedCountSnapshot {
  total: number;
  byTroop?: RenderedTroopCounts;
  heroes?: number;
}

export interface BattleTroopAudit {
  side: Side;
  troopTypeId: TroopTypeId;
  groupOpening: number;
  groupAlive: number;
  storeCreated: number;
  storeAlive: number;
  storeDying: number;
  storeDead: number;
  storeRemoved: number;
  renderedAlive: number | null;
  casualties: number;
  ok: boolean;
}

export interface CountAuditResult {
  ok: boolean;
  expectedAlive: number;
  storeAlive: number;
  rendered: number;
  heroExpected: number;
  heroRendered: number;
  troops: BattleTroopAudit[];
  message: string;
}

export interface CampaignCountAuditResult {
  ok: boolean;
  before: ArmyRoster;
  permanentDeaths: ArmyRoster;
  recruited: ArmyRoster;
  expectedAfter: ArmyRoster;
  actualAfter: ArmyRoster;
  message: string;
}

export class CountAuditor {
  audit(battle: BattleState, store: SoldierStore, rendered: number): CountAuditResult {
    return this.auditBattle(battle, store, { total: rendered });
  }

  auditBattle(battle: BattleState, store: SoldierStore, rendered: RenderedCountSnapshot): CountAuditResult {
    const troops: BattleTroopAudit[] = [];
    for (const side of ["player", "enemy"] as const) {
      for (const troopTypeId of TROOP_TYPE_IDS) {
        const groups = (side === "player" ? battle.playerGroups : battle.enemyGroups).filter(
          group => group.troopTypeId === troopTypeId
        );
        const groupOpening = groups.reduce((sum, group) => sum + group.openingCount, 0);
        const groupAlive = groups.reduce((sum, group) => sum + group.aliveCount, 0);
        const storeCreated = store.countCreated(side, troopTypeId);
        const storeAlive = store.countAlive(side, troopTypeId);
        const storeDying = store.countDying(side, troopTypeId);
        const storeDead = store.countDead(side, troopTypeId);
        const storeRemoved = storeCreated - storeAlive - storeDying - storeDead;
        const renderedAlive = rendered.byTroop?.[`${side}:${troopTypeId}`] ?? null;
        const casualties = groupOpening - groupAlive;
        const rowOk =
          groupOpening === storeCreated &&
          groupAlive === storeAlive &&
          groupOpening === storeAlive + storeDying + storeDead &&
          storeRemoved === 0 &&
          (renderedAlive === null || renderedAlive === storeAlive);
        troops.push({
          side,
          troopTypeId,
          groupOpening,
          groupAlive,
          storeCreated,
          storeAlive,
          storeDying,
          storeDead,
          storeRemoved,
          renderedAlive,
          casualties,
          ok: rowOk
        });
      }
    }

    const expectedAlive = troops.reduce((sum, row) => sum + row.groupAlive, 0);
    const storeAlive = store.getAliveCount();
    const heroExpected = battle.hero?.alive ? 1 : 0;
    const heroRendered = rendered.heroes ?? heroExpected;
    const ok =
      troops.every(row => row.ok) &&
      expectedAlive === storeAlive &&
      rendered.total === storeAlive &&
      heroExpected === heroRendered;
    return {
      ok,
      expectedAlive,
      storeAlive,
      rendered: rendered.total,
      heroExpected,
      heroRendered,
      troops,
      message: ok
        ? "battle count ok"
        : `battle count mismatch: groups=${expectedAlive}, store=${storeAlive}, rendered=${rendered.total}, hero=${heroExpected}/${heroRendered}`
    };
  }

  auditBattleApplication(before: CampaignState, result: BattleResult, after: CampaignState): CampaignCountAuditResult {
    const permanentDeaths = rosterFromResult(result, "permanentDeaths");
    const expectedAfter = rosterFromResult(result, "postBattleCount");
    const audit = campaignAudit(before.armyRoster, permanentDeaths, zeroRoster(), expectedAfter, after.armyRoster, "battle result");
    const resultMathOk = TROOP_TYPE_IDS.every(troopTypeId => {
      const troop = result.troopResults[troopTypeId];
      return (
        troop.openingCount === before.armyRoster[troopTypeId] &&
        troop.casualties === troop.openingCount - troop.survivingCount &&
        troop.permanentDeaths === 0 &&
        troop.wounded === troop.casualties &&
        troop.recoveredWounded === troop.wounded &&
        troop.postBattleCount === troop.openingCount &&
        troop.postBattleCount >= 0
      );
    });
    return resultMathOk ? audit : { ...audit, ok: false, message: "battle result casualty count mismatch" };
  }

  auditRecruitment(before: CampaignState, after: CampaignState): CampaignCountAuditResult {
    const recruited = after.recruitmentSession?.recruited ?? zeroRoster();
    const opening = after.recruitmentSession?.beforeRecruitmentRoster ?? before.armyRoster;
    const expectedAfter = addRoster(opening, recruited);
    return campaignAudit(opening, zeroRoster(), recruited, expectedAfter, after.armyRoster, "recruitment");
  }

  auditNextBattleOpening(campaign: CampaignState, battle: BattleState, store: SoldierStore): CampaignCountAuditResult {
    const opening = battle.beforeBattleRoster;
    const playerStoreCreated = TROOP_TYPE_IDS.reduce((sum, troopTypeId) => sum + store.countCreated("player", troopTypeId), 0);
    const ok = rosterEquals(campaign.armyRoster, opening) && playerStoreCreated === countArmyRoster(opening);
    return {
      ok,
      before: { ...campaign.armyRoster },
      permanentDeaths: zeroRoster(),
      recruited: zeroRoster(),
      expectedAfter: { ...campaign.armyRoster },
      actualAfter: { ...opening },
      message: ok
        ? "next battle opening count ok"
        : `next battle opening mismatch: campaign=${countArmyRoster(campaign.armyRoster)}, battle=${countArmyRoster(opening)}, store=${playerStoreCreated}`
    };
  }
}

function campaignAudit(
  before: ArmyRoster,
  permanentDeaths: ArmyRoster,
  recruited: ArmyRoster,
  expectedAfter: ArmyRoster,
  actualAfter: ArmyRoster,
  label: string
): CampaignCountAuditResult {
  const equationResult = TROOP_TYPE_IDS.every(
    troopTypeId => before[troopTypeId] - permanentDeaths[troopTypeId] + recruited[troopTypeId] === expectedAfter[troopTypeId]
  );
  const ok = equationResult && rosterEquals(expectedAfter, actualAfter);
  return {
    ok,
    before: { ...before },
    permanentDeaths: { ...permanentDeaths },
    recruited: { ...recruited },
    expectedAfter: { ...expectedAfter },
    actualAfter: { ...actualAfter },
    message: ok ? `${label} count ok` : `${label} count mismatch`
  };
}

function rosterFromResult(result: BattleResult, field: "permanentDeaths" | "postBattleCount"): ArmyRoster {
  return {
    swordsman: result.troopResults.swordsman[field],
    phalanx: result.troopResults.phalanx[field],
    archer: result.troopResults.archer[field]
  };
}

function zeroRoster(): ArmyRoster {
  return { swordsman: 0, phalanx: 0, archer: 0 };
}

function rosterEquals(left: ArmyRoster, right: ArmyRoster): boolean {
  return TROOP_TYPE_IDS.every(troopTypeId => left[troopTypeId] === right[troopTypeId]);
}

function addRoster(left: ArmyRoster, right: ArmyRoster): ArmyRoster {
  return {
    swordsman: left.swordsman + right.swordsman,
    phalanx: left.phalanx + right.phalanx,
    archer: left.archer + right.archer
  };
}

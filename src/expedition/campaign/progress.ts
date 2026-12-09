import { expeditionBalance as B, troops } from "../data/balance";
import { metaUpgrades, stages } from "../data/campaign";
import { formations } from "../data/formations";
import { createRewardOffer } from "./rewards";
import { initialiseRegiments } from "./regiments";
import { initialiseRoute, routeStage } from "./routes";
import { routeRules } from "../data/routes";
import { battlefields } from "../data/battlefields";
import { commitRegimentResult } from "./regiment-results";
import { recoverRegimentCasualties } from "./casualty-recovery";
import type {
  BattleResult,
  BattleSetup,
  ExpeditionSave,
  HeroKind,
  FormationId,
  MetaKey,
  Profile,
  RunState,
  UnitKind,
} from "../model";

export function newProgress(): ExpeditionSave {
  return {
    version: 7,
    profile: {
      points: 0,
      upgrades: { vitality: 0, weapons: 0, logistics: 0 },
      completedRuns: 0,
    },
    run: null,
  };
}
export function newRun(profile: Profile, hero: HeroKind, id: string): RunState {
  const kinds: UnitKind[] = [
    ...Array<UnitKind>(24).fill("infantry"),
    ...Array<UnitKind>(8).fill("spearman"),
    ...Array<UnitKind>(8).fill("archer"),
  ];
  return {
    id,
    hero,
    selectedFormation: "standard",
    stage: 0,
    gold: B.initialGold,
    nextSoldierId: kinds.length,
    roster: kinds.map((kind, id) => ({ id, kind, wounded: false })),
    phase: "preparation",
    result: null,
    banked: false,
    runUpgrades: {},
    pendingOffer: null,
    rewardHistory: [],
    rewardStartStage: 0,
    bonuses: {
      health: profile.upgrades.vitality * metaUpgrades.vitality.value,
      damage: profile.upgrades.weapons * metaUpgrades.weapons.value,
      income: profile.upgrades.logistics * metaUpgrades.logistics.value,
    },
  };
}
export function recruit(run: RunState, kind: UnitKind, count: number): boolean {
  if (run.regiments) return false;
  if (
    run.phase !== "preparation" ||
    !Number.isInteger(count) ||
    count <= 0 ||
    count > B.maxRecruitBatch
  )
    return false;
  if (
    run.roster.length + count > B.armyCap ||
    run.gold < troops[kind].cost * count
  )
    return false;
  run.gold -= troops[kind].cost * count;
  for (let i = 0; i < count; i++)
    run.roster.push({ id: run.nextSoldierId++, kind, wounded: false });
  return true;
}
export function battleSetup(run: RunState): BattleSetup {
  const stage = routeStage(run);
  return {
    ...(run.regiments
      ? {
          regiments: run.regiments,
          denseDeployment: true,
          world: battlefields.expedition,
        }
      : {}),
    ...(run.rewardVersion === "basic"
      ? {
          enemyHealthScale:
            routeRules.enemyHealth[Math.floor(run.stage / 5)] *
            routeRules.enemyHorde.health,
          enemyDamageScale:
            routeRules.enemyDamage[Math.floor(run.stage / 5)] *
            routeRules.enemyHorde.damage,
          enemyArmorScale: routeRules.enemyArmor * routeRules.enemyHorde.armor,
          enemyEliteCount: stage.elite
            ? routeRules.eliteCounts[Math.floor(run.stage / 5)]
            : 0,
          enemyEliteHealth:
            routeRules.eliteHealth * routeRules.enemyHorde.health,
          enemyEliteDamage:
            routeRules.eliteDamage * routeRules.enemyHorde.damage,
        }
      : run.regiments
        ? {
            enemyHealthScale: routeRules.enemyHorde.health,
            enemyDamageScale: routeRules.enemyHorde.damage,
            enemyArmorScale: routeRules.enemyHorde.armor,
          }
        : {}),
    roster: run.roster,
    enemies: stage.enemies,
    hero: run.hero,
    terrain: stage.terrain,
    highlandId: stage.highlandId,
    bonuses: run.bonuses,
    enemyScale: stage.enemyScale,
    seed: run.stage + 1,
    formation: run.selectedFormation,
    runUpgrades: { ...run.runUpgrades },
  };
}
export function selectFormation(
  run: RunState,
  formation: FormationId,
): boolean {
  if (
    (run.phase !== "preparation" && run.phase !== "battle") ||
    !Object.hasOwn(formations, formation)
  )
    return false;
  run.selectedFormation = formation;
  return true;
}
export function beginBattle(run: RunState): boolean {
  if (
    run.phase !== "preparation" ||
    !(run.roster.length || run.regiments?.length)
  )
    return false;
  run.phase = "battle";
  return true;
}
export function retireRun(progress: ExpeditionSave): boolean {
  const run = progress.run;
  if (!run || run.phase !== "preparation") return false;
  run.phase = "battle";
  return settleBattle(progress, {
    victory: false,
    reason: "retired",
    deadRosterIds: [],
    kills: 0,
    casualties: 0,
    seconds: 0,
  });
}
export function settleBattle(
  progress: ExpeditionSave,
  result: BattleResult,
  rewardPolicy?: import("./rewards").RewardPolicy,
): boolean {
  const run = progress.run;
  if (!run || run.phase !== "battle") return false;
  const dead = new Set(result.deadRosterIds);
  if (
    run.regiments &&
    (dead.size !== result.casualties ||
      dead.size !== result.deadRosterIds.length ||
      result.deadRosterIds.some((id) => !run.roster.some((s) => s.id === id)))
  )
    return false;
  if (!commitRegimentResult(run, result)) return false;
  const recoveredRosterIds = run.regiments
    ? recoverRegimentCasualties(run, dead)
    : undefined;
  const gold = result.victory
    ? Math.floor(
        (routeStage(run).reward + result.kills * B.killGold) *
          (1 + run.bonuses.income),
      )
    : 0;
  const terminal = !result.victory || run.stage === stages.length - 1;
  const points = terminal
    ? Math.max(
        Number(result.kills > 0),
        (run.stage + Number(result.victory)) * B.runPointsPerStage +
          Math.floor(result.kills / B.runKillPointDivisor),
      )
    : 0;
  run.result = { ...result, recoveredRosterIds, gold, points };
  run.gold += gold;
  run.phase = "result";
  run.pendingOffer =
    result.victory && !terminal
      ? (rewardPolicy?.createOffer(run) ?? createRewardOffer(run))
      : null;
  if (result.victory) {
    if (
      run.route &&
      !run.route.visitedNodeIds.includes(run.route.currentMapNodeId)
    )
      run.route.visitedNodeIds.push(run.route.currentMapNodeId);
    // Always derive from maximum HP next battle. Previously wounded survivors fully recover.
    if (!run.regiments)
      for (const soldier of run.roster) soldier.wounded = dead.has(soldier.id);
  }
  if (terminal && !run.banked) {
    progress.profile.points += points;
    progress.profile.completedRuns++;
    run.banked = true;
  }
  return true;
}
export function newRegimentRun(
  profile: Profile,
  hero: HeroKind,
  id: string,
): RunState {
  const run = newRun(profile, hero, id);
  run.rewardVersion = "basic";
  initialiseRegiments(run);
  initialiseRoute(run);
  return run;
}
export function nextStage(run: RunState): boolean {
  if (
    run.phase !== "result" ||
    !run.result?.victory ||
    run.stage >= stages.length - 1
  )
    return false;
  if (!run.pendingOffer) return false;
  run.phase = "reward";
  return true;
}
export function upgradeMeta(progress: ExpeditionSave, key: MetaKey): boolean {
  if (progress.run && !progress.run.banked) return false;
  const level = progress.profile.upgrades[key],
    definition = metaUpgrades[key],
    cost = definition.cost * (level + 1);
  if (level >= definition.cap || progress.profile.points < cost) return false;
  progress.profile.points -= cost;
  progress.profile.upgrades[key]++;
  return true;
}

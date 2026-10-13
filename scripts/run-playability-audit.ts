import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { CampaignState } from "../src/app/game-types";
import { createDefaultCampaign } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import {
  applyBattleResult,
  beginRecruitment,
  completeRecruitment,
  recruitDuringCampaign
} from "../src/campaign/campaign-manager";
import { stages } from "../src/data/stages";
import { CountAuditor } from "../src/debug/count-auditor";

const HERO_IDS = ["warrior", "archer", "mage"] as const;
const STRATEGIES = ["none", "balanced", "single-troop"] as const;
const SEEDS = Array.from({ length: 30 }, (_, index) => 202100 + index);
const STEP_SECONDS = 1 / 20;
const MAX_TICKS = 20 * 300;
const auditor = new CountAuditor();

type Strategy = (typeof STRATEGIES)[number];

interface SimulationRow {
  seed: number;
  heroId: string;
  strategy: Strategy;
  stagesCleared: number;
  firstStageWon: boolean;
  completedFive: boolean;
  failedStage: string;
  timedOut: boolean;
  totalBattleSeconds: number;
  woundedCasualties: number;
  heroDowns: number;
  finalGold: number;
  finalSwordsmen: number;
  finalPhalanx: number;
  finalArchers: number;
}

const rows: SimulationRow[] = [];
for (const heroId of HERO_IDS) {
  for (const strategy of STRATEGIES) {
    for (const seed of SEEDS) rows.push(runCampaign(seed, heroId, strategy));
  }
}

const aggregate = HERO_IDS.flatMap(heroId =>
  STRATEGIES.map(strategy => summarize(rows.filter(row => row.heroId === heroId && row.strategy === strategy), heroId, strategy))
);
const report = {
  generatedAt: new Date().toISOString(),
  configuration: {
    seeds: SEEDS,
    heroes: HERO_IDS,
    strategies: STRATEGIES,
    stages: stages.slice(0, 5).map(stage => stage.id),
    maxBattleSeconds: MAX_TICKS * STEP_SECONDS
  },
  aggregate,
  rows
};

const jsonPath = resolve("docs/audit-data/task01-playability.json");
const csvPath = resolve("docs/audit-data/task01-playability.csv");
mkdirSync(dirname(jsonPath), { recursive: true });
writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
writeFileSync(csvPath, toCsv(rows), "utf8");
console.log(JSON.stringify({ aggregate, outputs: [jsonPath, csvPath] }, null, 2));

function runCampaign(seed: number, heroId: string, strategy: Strategy): SimulationRow {
  let campaign = createDefaultCampaign(seed);
  campaign = { ...campaign, selectedHeroId: heroId };
  let stagesCleared = 0;
  let totalBattleSeconds = 0;
  let heroDowns = 0;
  let timedOut = false;
  let failedStage = "";

  for (let index = 0; index < 5; index += 1) {
    const stage = stages[campaign.stageIndex];
    const engine = new BattleEngine(campaign, stage, "standard", {
      battleId: `sim-${seed}-${heroId}-${strategy}-${stage.id}`
    });
    let tick = 0;
    while (!engine.battle.result && tick < MAX_TICKS) {
      if (shouldUseHeroSkill(engine)) engine.useHeroSkill();
      engine.step(STEP_SECONDS);
      tick += 1;
    }
    totalBattleSeconds += engine.battle.elapsedTime;
    if (!engine.battle.result) {
      timedOut = true;
      failedStage = stage.id;
      break;
    }
    if (engine.battle.result.hero?.downed) heroDowns += 1;
    const applied = applyBattleResult(campaign, engine.battle.result);
    const countAudit = auditor.auditBattleApplication(campaign, engine.battle.result, applied.campaign);
    if (!countAudit.ok) throw new Error(`Simulation campaign count mismatch: ${countAudit.message}`);
    campaign = applied.campaign;
    if (engine.battle.result.victor !== "player") {
      failedStage = stage.id;
      break;
    }
    stagesCleared += 1;
    campaign = beginRecruitment(campaign, engine.battle.result);
    campaign = applyStrategy(campaign, strategy);
    campaign = completeRecruitment(campaign).campaign;
  }

  return {
    seed,
    heroId,
    strategy,
    stagesCleared,
    firstStageWon: stagesCleared >= 1,
    completedFive: stagesCleared >= 5,
    failedStage,
    timedOut,
    totalBattleSeconds: round(totalBattleSeconds),
    woundedCasualties: campaign.totalCasualties,
    heroDowns,
    finalGold: campaign.gold,
    finalSwordsmen: campaign.armyRoster.swordsman,
    finalPhalanx: campaign.armyRoster.phalanx,
    finalArchers: campaign.armyRoster.archer
  };
}

function shouldUseHeroSkill(engine: BattleEngine): boolean {
  const hero = engine.battle.hero;
  if (!hero?.alive || hero.skillCooldownRemaining > 0) return false;
  return engine.battle.enemyGroups.some(group => {
    if (group.aliveCount <= 0) return false;
    return Math.hypot(group.centerX - hero.x, group.centerY - hero.y) <= Math.max(300, hero.attackRange * 1.4);
  });
}

function applyStrategy(campaign: CampaignState, strategy: Strategy): CampaignState {
  if (strategy === "none") return campaign;
  if (strategy === "single-troop") return recruitDuringCampaign(campaign, "swordsman", "max");

  let next = campaign;
  const rotation = ["phalanx", "archer", "swordsman", "swordsman"] as const;
  let cursor = 0;
  while (next.gold >= 10) {
    const troopTypeId = rotation[cursor % rotation.length];
    const beforeGold = next.gold;
    next = recruitDuringCampaign(next, troopTypeId, 1);
    cursor += 1;
    if (next.gold === beforeGold && cursor % rotation.length === 0) break;
  }
  return next;
}

function summarize(group: SimulationRow[], heroId: string, strategy: Strategy): Record<string, string | number> {
  return {
    heroId,
    strategy,
    campaigns: group.length,
    firstStageWinRate: rate(group.filter(row => row.firstStageWon).length, group.length),
    fiveStageCompletionRate: rate(group.filter(row => row.completedFive).length, group.length),
    averageStagesCleared: round(average(group.map(row => row.stagesCleared))),
    averageWoundedCasualties: round(average(group.map(row => row.woundedCasualties))),
    averageFinalArmy: round(average(group.map(row => row.finalSwordsmen + row.finalPhalanx + row.finalArchers))),
    averageFinalGold: round(average(group.map(row => row.finalGold))),
    averageBattleSeconds: round(average(group.map(row => row.totalBattleSeconds))),
    mostCommonFailureStage: mostCommon(group.map(row => row.failedStage).filter(Boolean)),
    heroDownRate: rate(group.reduce((sum, row) => sum + row.heroDowns, 0), Math.max(1, group.length * 5)),
    timeouts: group.filter(row => row.timedOut).length
  };
}

function toCsv(data: SimulationRow[]): string {
  const headers = Object.keys(data[0]) as Array<keyof SimulationRow>;
  const lines = data.map(row => headers.map(header => String(row[header])).join(","));
  return `${headers.join(",")}\n${lines.join("\n")}\n`;
}

function rate(value: number, total: number): number {
  return round(total > 0 ? value / total : 0);
}

function average(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length);
}

function mostCommon(values: string[]): string {
  if (values.length === 0) return "none";
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((left, right) => right[1] - left[1])[0][0];
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BattleEngine } from "../src/expedition/battle/engine";
import { stages } from "../src/expedition/data/campaign";
import {
  newProgress,
  newRun,
  recruit,
  battleSetup,
  beginBattle,
  settleBattle,
  nextStage,
} from "../src/expedition/campaign/progress";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import type { HeroKind, UnitKind } from "../src/expedition/model";
import { AIMetrics } from "./ai-metrics";

const argv = process.argv.slice(2);
const compareIndex = argv.indexOf("--compare");
const outputIndex = argv.indexOf("--output");
const engineIndex = argv.indexOf("--engine");
const heroIndex = argv.indexOf("--hero");
const probeIndex = argv.indexOf("--probe-stage");
const heroes: HeroKind[] = ["warrior", "ranger", "mage"];
const selected =
  heroIndex < 0 ? heroes : heroes.filter((h) => h === argv[heroIndex + 1]);
if (!selected.length) throw new Error("Unknown hero");
const Engine: typeof BattleEngine =
  engineIndex >= 0
    ? (await import(pathToFileURL(resolve(argv[engineIndex + 1])).href))
        .BattleEngine
    : BattleEngine;
const output =
  outputIndex < 0
    ? "docs/rework/baseline-before-feel-pass.json"
    : argv[outputIndex + 1];
const rows = [];
for (const hero of selected) {
  const progress = newProgress();
  progress.run = newRun(progress.profile, hero, "smoke");
  const run = progress.run;
  const purchases: UnitKind[] =
    hero === "warrior"
      ? [
          "infantry",
          "infantry",
          "spearman",
          "archer",
          "archer",
          "infantry",
          "spearman",
          "archer",
          "archer",
          "cavalry",
        ]
      : ["infantry", "infantry", "spearman", "archer", "archer", "cavalry"];
  let purchase = 0;
  for (const stage of stages) {
    while (recruit(run, purchases[purchase % purchases.length], 1)) purchase++;
    const openingGold = run.gold;
    const army = run.roster.length;
    const battle = new Engine({ ...battleSetup(run), runUpgrades: {} });
    const metrics =
      probeIndex >= 0 && stage.id === Number(argv[probeIndex + 1])
        ? new AIMetrics(battle)
        : undefined;
    beginBattle(run);
    for (let tick = 0; tick < 3601 && !battle.result; tick++) {
      battle.step();
      if (tick % 20 === 0) battle.useSkill();
      metrics?.tick(0);
    }
    if (!battle.result) throw new Error(`Missing result: ${hero}/${stage.id}`);
    settleBattle(progress, battle.result);
    rows.push({
      hero,
      stage: stage.id,
      seed: battle.setup.seed,
      victory: battle.result.victory,
      reason: battle.result.reason,
      seconds: battle.result.seconds,
      kills: battle.result.kills,
      casualties: battle.result.casualties,
      remaining: battle.store.alive[0],
      openingGold,
      earnedGold: run.gold - openingGold,
      settledGold: run.gold,
      army,
      ...(metrics ? { setup: battle.setup, ai: metrics.report() } : {}),
    });
    console.info(`baseline ${hero}/${stage.id}: ${battle.result.reason}`);
    if (!battle.result.victory) break;
    if (nextStage(run)) {
      const offer = run.pendingOffer!;
      if (!selectRunUpgrade(run, offer.offerId, offer.candidates[0]))
        throw new Error("Reward selection failed");
    }
  }
}
const report = {
  format: 1,
  mode: "same smoke rotation, fixed run ID, no run effects, skill every 20 ticks",
  rows,
};
if (compareIndex >= 0) {
  const previous = JSON.parse(readFileSync(argv[compareIndex + 1], "utf8"));
  if (JSON.stringify(previous.rows) !== JSON.stringify(rows))
    throw new Error("Campaign baseline differs");
  console.info(`PASS: ${rows.length} complete campaign rows match exactly`);
}
mkdirSync("docs/rework", { recursive: true });
writeFileSync(output, JSON.stringify(report, null, 2) + "\n");
if (
  rows.some((row) => !row.victory) ||
  rows.length !== selected.length * stages.length
)
  process.exitCode = 1;

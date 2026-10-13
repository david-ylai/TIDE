import { mkdirSync, writeFileSync } from "node:fs";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";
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
import { migrateExpeditionSave } from "../src/expedition/platform/storage";
import type { RunUpgradeStacks } from "../src/expedition/run-upgrade-model";
import type { UnitKind } from "../src/expedition/model";

const output = "artifacts/rework/step-6";
mkdirSync(output, { recursive: true });
const builds: {
  name: string;
  scene: "A" | "B" | "C";
  loadout: "line" | "flank" | "pike";
  upgrades: RunUpgradeStacks;
}[] = [
  {
    name: "shield-arrow",
    scene: "A",
    loadout: "line",
    upgrades: {
      "shield-cover": 2,
      "hold-counter": 1,
      "focused-volley": 1,
      "piercing-arrows": 1,
    },
  },
  {
    name: "anti-cavalry",
    scene: "C",
    loadout: "pike",
    upgrades: { "steady-pike": 1, "pike-retaliation": 1, "combined-arms": 1 },
  },
  {
    name: "breakthrough",
    scene: "B",
    loadout: "flank",
    upgrades: { "rider-reform": 1, breakthrough: 1 },
  },
];
const comparisons = [];
for (const build of builds)
  for (const upgraded of [false, true]) {
    const engine = new BattleEngine({
      ...trialSetup(build.scene, "warrior", 1, {
        showcase: true,
        loadout: build.loadout,
      }),
      runUpgrades: upgraded ? build.upgrades : {},
    });
    let extraArrows = 0,
      pierced = 0,
      reforms = 0,
      auraQueries = 0;
    const paths: NonNullable<
        import("../src/expedition/model").Impact["projectilePath"]
      >[] = [],
      recharging = new Set<number>();
    for (let t = 0; t < 3601 && !engine.result; t++) {
      engine.step();
      if (t % 20 === 0) engine.useSkill();
      auraQueries = Math.max(auraQueries, engine.combat.guards.queriesLastTick);
      for (const u of engine.store.units)
        if (u.recharge && !recharging.has(u.id)) {
          recharging.add(u.id);
          reforms++;
        }
      for (const e of engine.events.gameplay) {
        if (e.type === "impactScheduled") {
          const impact = engine.combat.impacts.find((i) => i.id === e.impactId);
          if (impact?.upgradeId === "focused-volley") extraArrows++;
          if (impact?.projectilePath) paths.push(impact.projectilePath);
        }
      }
    }
    pierced = paths.filter((p) => p.hitIds.length === 2).length;
    comparisons.push({
      name: build.name,
      upgraded,
      result: engine.result,
      skills: engine.statistics.skills,
      cavalry: engine.statistics.cavalry[0],
      damage: engine.statistics.damage,
      extraArrows,
      pierced,
      ridersReformed: reforms,
      maximumAuraQueries: auraQueries,
    });
  }
writeFileSync(
  `${output}/build-comparisons.json`,
  JSON.stringify(comparisons, null, 2),
);
console.log("build-comparisons", JSON.stringify(comparisons));

// Real campaign actions, earned gold only, chosen seeded rewards, reload validation every stage.
if (process.argv.includes("--comparisons-only")) process.exit(0);
const progress = newProgress();
progress.run = newRun(progress.profile, "warrior", "step6-playable-campaign");
const purchases: UnitKind[] = [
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
];
const preference = [
  "shield-cover",
  "focused-volley",
  "hold-counter",
  "guardian-slash",
  "steady-pike",
  "pike-retaliation",
  "combined-arms",
  "reserves",
  "field-armor",
  "skill-drill",
  "piercing-arrows",
  "breakthrough",
  "rider-reform",
];
const stages = [];
let purchase = 0;
while (!progress.run.banked) {
  const run = progress.run;
  while (recruit(run, purchases[purchase % purchases.length], 1)) purchase++;
  const engine = new BattleEngine(battleSetup(run));
  beginBattle(run);
  for (let t = 0; t < 3601 && !engine.result; t++) {
    engine.step();
    if (t % 20 === 0) engine.useSkill();
  }
  if (!engine.result) throw new Error("Campaign did not settle");
  settleBattle(progress, engine.result);
  const row = {
    stage: run.stage + 1,
    army: run.roster.length,
    gold: run.gold,
    result: engine.result,
    candidates: run.pendingOffer?.candidates ?? [],
    selected: null as string | null,
  };
  if (nextStage(run)) {
    const offer = run.pendingOffer!;
    const selected =
      preference.find((id) => offer.candidates.includes(id)) ??
      offer.candidates[0];
    if (!selectRunUpgrade(run, offer.offerId, selected))
      throw new Error("Choice rejected");
    row.selected = selected;
  }
  migrateExpeditionSave(progress);
  stages.push(row);
  console.log("reward-campaign", JSON.stringify(row));
}
writeFileSync(
  `${output}/reward-campaign.json`,
  JSON.stringify(
    {
      stages,
      profile: progress.profile,
      runUpgrades: progress.run.runUpgrades,
      history: progress.run.rewardHistory,
    },
    null,
    2,
  ),
);
if (stages.length !== 15 || stages.some((s) => !s.result.victory))
  throw new Error("Reward campaign failed");

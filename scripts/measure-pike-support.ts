import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { BattleEngine } from "../src/expedition/battle/engine";
import { trialSetup } from "../src/expedition/trials/setup";
import { heroes, troops } from "../src/expedition/data/balance";
import type { BattleSetup, UnitKind } from "../src/expedition/model";

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const reference = arg("reference-engine", "");
const oldEngine: typeof BattleEngine | null = reference
  ? (await import(pathToFileURL(resolve(reference)).href)).BattleEngine
  : null;
const oldBalance = reference
  ? await import(
      pathToFileURL(resolve(dirname(reference), "../data/balance.ts")).href
    )
  : null;
const baseStatsUnchanged =
  !oldBalance ||
  (JSON.stringify(oldBalance.troops) === JSON.stringify(troops) &&
    JSON.stringify(oldBalance.heroes) === JSON.stringify(heroes));

function duel(Engine: typeof BattleEngine, kind: UnitKind) {
  const setup: BattleSetup = {
    roster: Array.from({ length: 100 }, (_, id) => ({
      id,
      kind,
      wounded: false,
    })),
    enemies: [{ kind: "infantry", count: 100 }],
    hero: "warrior",
    terrain: "plains",
    formation: "standard",
    seed: 1,
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
    runUpgrades: {},
  };
  const engine = new Engine(setup);
  let damage = 0;
  engine.events.subscribe((e) => {
    if (
      e.type === "damage" &&
      e.observation?.source.team === 0 &&
      !e.observation.source.hero
    )
      damage += e.amount;
  });
  while (!engine.result) engine.step();
  return {
    count: 100,
    damage,
    perSoldier: damage / 100,
    seconds: engine.time,
    result: engine.result,
  };
}
function interception(Engine: typeof BattleEngine) {
  const engine = new Engine(
    trialSetup("C", "warrior", 1, { showcase: true, loadout: "pike" }),
  );
  const blocked = new Set<number>();
  engine.events.subscribe((e) => {
    if (e.type === "chargeBlocked" && e.team === 1 && e.targetId !== null)
      blocked.add(e.targetId);
  });
  while (!engine.result) engine.step();
  return {
    uniqueBlockedRiders: blocked.size,
    riders: 16,
    successRate: blocked.size / 16,
    bracedStops: engine.statistics.cavalry[1].bracedStops,
    seconds: engine.time,
    result: engine.result,
  };
}
const measure = (Engine: typeof BattleEngine) => ({
  infantry: duel(Engine, "infantry"),
  pike: duel(Engine, "spearman"),
  interception: interception(Engine),
});
const before = oldEngine ? measure(oldEngine) : null;
const after = measure(BattleEngine);
const ratio = after.pike.perSoldier / after.infantry.perSoldier;
const preserved =
  !before ||
  after.interception.successRate >= before.interception.successRate * 0.9;
const output = arg("json", "docs/rework/pike-support-comparison.json");
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  JSON.stringify(
    {
      format: 1,
      reference: reference || null,
      method:
        "100 recruited infantry or pikes against identical 100 infantry; hero excluded from damage; no skills or effects; C pike showcase counts unique stopped riders, not repeated stops",
      before,
      after,
      checks: {
        outputRatio: ratio,
        outputPass: ratio >= 0.5,
        interceptionPass: preserved,
        baseStatsUnchanged,
      },
    },
    null,
    2,
  ) + "\n",
);
console.log(
  JSON.stringify({
    outputRatio: ratio,
    interceptionBefore: before?.interception.successRate,
    interceptionAfter: after.interception.successRate,
    interceptionPass: preserved,
  }),
);
if (ratio < 0.5 || !preserved || !baseStatsUnchanged) process.exitCode = 1;

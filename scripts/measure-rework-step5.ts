import { mkdirSync, writeFileSync } from "node:fs";
import { measureContact } from "../tests/helpers/expedition-duels";
import { TrialSession } from "../src/expedition/trials/session";
const report = {
  conditions:
    "Contact-only, full HP, plains, no bonuses/skills/charges, defender does not retaliate; excludes pursuit and crowd damage.",
  unchangedTroopStats: true,
  rows: [
    measureContact("spearman", "spearman"),
    measureContact("infantry", "infantry"),
    measureContact("infantry", "archer"),
  ],
};
mkdirSync("artifacts/rework/step-5", { recursive: true });
writeFileSync(
  "artifacts/rework/step-5/contact-tempo.json",
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report));
const trials = [];
for (const id of ["A", "B", "C"] as const)
  for (const loadout of ["line", "flank", "pike"] as const) {
    const session = new TrialSession({
      trialId: id,
      hero: "warrior",
      seed: 1,
      showcase: true,
      loadout,
    });
    while (!session.engine!.result && session.tick < 3601) session.step();
    const s = session.snapshot();
    trials.push({
      id,
      loadout,
      budget: s.budget,
      result: s.result,
      cavalry: s.metrics!.cavalry,
      hash: s.metrics!.damageTraceHash,
    });
  }
writeFileSync(
  "artifacts/rework/step-5/equal-budget-simulation.json",
  JSON.stringify(trials, null, 2),
);
console.log(
  JSON.stringify(
    trials.map((t) => ({
      id: t.id,
      loadout: t.loadout,
      result: t.result!.reason,
      seconds: t.result!.seconds,
      cavalry: t.cavalry,
    })),
  ),
);

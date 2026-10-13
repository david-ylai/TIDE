import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { BattleEngine } from "../src/expedition/battle/engine";
import { aiScenarios, aiSetup } from "./ai-scenarios";
import { AIMetrics } from "./ai-metrics";
import { aiFailures } from "./ai-acceptance";
const output = process.argv[2] ?? "docs/rework/task05-ai-after.json";
const chosen = process.argv.includes("--scenario")
  ? Number(process.argv[process.argv.indexOf("--scenario") + 1])
  : 0;
const results = [];
for (const scenario of aiScenarios.filter((s) => !chosen || s.id === chosen)) {
  const battle = new BattleEngine(aiSetup(scenario)),
    metrics = new AIMetrics(battle);
  while (!battle.result) {
    const start = performance.now();
    battle.step(true);
    metrics.tick(performance.now() - start);
  }
  const row = {
    id: scenario.id,
    name: scenario.name,
    result: battle.result.reason,
    seconds: battle.time,
    ...metrics.report(),
  };
  const failures = aiFailures(row);
  results.push({ ...row, failures });
  if (process.argv.includes("--probe"))
    console.info(
      JSON.stringify({
        anchors: battle.formation.anchors,
        squads: battle.squads
          .filter((s) =>
            s.members.some((id) => battle.store.require(id).hp > 0),
          )
          .map((s) => ({
            id: s.id,
            team: s.team,
            kind: s.kind,
            x: s.x,
            y: s.y,
            home: s.home,
            pending: s.pendingHome,
            live: s.members
              .filter((id) => battle.store.require(id).hp > 0)
              .slice(0, 2)
              .map((id) => {
                const u = battle.store.require(id);
                return {
                  id,
                  x: u.x,
                  y: u.y,
                  target: u.target,
                  intent: u.movementIntent,
                  stuck: u.stuck,
                  slot: [u.slotX, u.slotY],
                };
              }),
          })),
      }),
    );
  console.info(
    JSON.stringify({
      id: row.id,
      result: row.result,
      seconds: row.seconds,
      contact: row.contactRatio,
      stuck: row.maxStuck,
      invalidStarts: row.invalidMeleeStarts,
      aiMean: row.aiMs.mean,
      simulationMean: row.simulationMs.mean,
      failures,
    }),
  );
}
mkdirSync(dirname(output), { recursive: true });
writeFileSync(
  output,
  JSON.stringify(
    {
      format: 2,
      method:
        "Fixed 20Hz, no skill or upgrades; real rbush; observer excluded from AI/simulation timing; hero excluded from soldier ratios; all eight original populations",
      results,
    },
    null,
    2,
  ) + "\n",
);
if (results.some((r) => r.failures.length > 0)) process.exitCode = 1;

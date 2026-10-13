/* global process, console */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";

// Reuse the same real controls, replay, storage and 2000-soldier browser checks.
const output = path.resolve("artifacts/rework/step-4");
process.env.TIDEFRONT_MARCH_OUTPUT = output;
await import("./audit-rework-step3.mjs");
const previous = JSON.parse(
  await readFile("artifacts/rework/step-3/trials/baseline.json", "utf8"),
);
const current = JSON.parse(
  await readFile(path.join(output, "trials/baseline.json"), "utf8"),
);
const comparisons = current.rows.map((row) => {
  const before = previous.rows.find((p) => p.id === row.id);
  assert.deepEqual(row.options, before.options);
  assert.equal(row.metrics.peakLiveSoldiers, before.metrics.peakLiveSoldiers);
  const summarize = (trial) => ({
    result: trial.result.reason,
    seconds: trial.metrics.durationSeconds,
    ridersHittingArchers: trial.metrics.cavalryHittingArchers,
    reversalRate: trial.metrics.reversalRate,
    gapMedian: trial.metrics.gaps.medianSeconds,
  });
  if (row.id === "B") {
    assert.ok(row.metrics.cavalryHittingArchersBy20Seconds >= 4);
    assert.ok(row.metrics.enemyArchers.moved > 0);
    assert.ok(row.metrics.enemyArchers.attackWindup > 0);
    assert.ok(row.metrics.cavalry[0].effectiveImpacts > 0);
    for (const team of [0, 1])
      assert.ok(
        row.metrics.kinds.find((k) => k.team === team && k.kind === "infantry")
          .taken > 0,
      );
  }
  return {
    trial: row.id,
    previous: summarize(before),
    current: summarize(row),
    cavalryBy20Seconds: row.metrics.cavalryHittingArchersBy20Seconds,
    cavalry: row.metrics.cavalry,
  };
});
await writeFile(
  path.join(output, "step-3-comparison.json"),
  JSON.stringify(comparisons, null, 2),
);
console.log(JSON.stringify(comparisons, null, 2));

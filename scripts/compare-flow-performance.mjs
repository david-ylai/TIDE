import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
const beforePath =
  process.argv[2] ?? "docs/rework/baseline-perf-before-flow.json";
const afterPath =
  process.argv[3] ?? "docs/rework/performance-flow-query-buffers.json";
const before = JSON.parse(await readFile(beforePath, "utf8"));
const after = JSON.parse(await readFile(afterPath, "utf8"));
const a = before.aggregate,
  b = after.aggregate;
const checks = {
  threeSamples: before.samples.length === 3 && after.samples.length === 3,
  simulation: b.simulationMean <= a.simulationMean * 1.1,
  rendering: b.renderingMean <= a.renderingMean + 1.5,
  p95: b.renderingP95 <= 10,
  speed: b.effectiveSpeed >= 3.2,
  oneToOne: after.samples.every((sample) =>
    [sample.audit, sample.fastAudit, ...sample.lods].every(
      (audit) => audit.liveSoldiers === audit.drawnSoldiers,
    ),
  ),
};
const output = {
  beforePath,
  afterPath,
  simulationChangePercent: (b.simulationMean / a.simulationMean - 1) * 100,
  renderingChangeMs: b.renderingMean - a.renderingMean,
  before: a,
  after: b,
  checks,
};
await writeFile(
  "docs/rework/performance-flow-comparison.json",
  JSON.stringify(output, null, 2) + "\n",
);
process.stdout.write(JSON.stringify(output) + "\n");
if (Object.values(checks).some((pass) => !pass)) process.exitCode = 1;

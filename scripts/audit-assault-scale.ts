import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { BattleEngine } from "../src/expedition/battle/engine";
import {
  newProgress,
  newRegimentRun,
  battleSetup,
} from "../src/expedition/campaign/progress";
import { initialiseRegiments } from "../src/expedition/campaign/regiments";
import { battlefields } from "../src/expedition/data/battlefields";
import { unitKinds } from "../src/expedition/model";

const baseline = process.argv.includes("--baseline"),
  horde = process.argv.includes("--horde"),
  highland = process.argv.includes("--highland"),
  complete = process.argv.includes("--complete"),
  rows = [];
for (const count of [400, 800]) {
  const r = newRegimentRun(newProgress().profile, "warrior", "scale-audit");
  r.stage = 14;
  r.regiments = undefined;
  r.roster = Array.from({ length: count }, (_, id) => ({
    id,
    kind: unitKinds[Math.floor(id / (count / 4))],
    wounded: false,
  }));
  r.nextSoldierId = count;
  initialiseRegiments(r);
  const b = new BattleEngine({
    ...battleSetup(r),
    world: baseline ? undefined : battlefields.expedition,
    terrain: highland ? "highland" : "plains",
    highlandId: highland ? "twin-rear" : undefined,
    enemyEliteCount: 0,
    enemies: unitKinds.map((kind) => ({ kind, count: count / 4 })),
  });
  const samples: number[] = [],
    overlap: number[] = [];
  const started = performance.now();
  const initial = {
    friendly: {
      minX: Math.min(
        ...b.store.units.filter((u) => u.team === 0 && !u.hero).map((u) => u.x),
      ),
      maxX: Math.max(
        ...b.store.units.filter((u) => u.team === 0 && !u.hero).map((u) => u.x),
      ),
    },
    frontGap:
      Math.min(
        ...b.store.units.filter((u) => u.team === 0 && !u.hero).map((u) => u.y),
      ) -
      Math.max(...b.store.units.filter((u) => u.team === 1).map((u) => u.y)),
  };
  for (let t = 0; t < (complete ? 3601 : 600) && !b.result; t++) {
    b.step(!complete);
    if (complete && t % 20 === 0) b.useSkill();
    if (!complete && t >= 40) samples.push(b.lastAIMilliseconds);
    assert.equal(b.store.units.length, count * 2 + 1);
    assert.equal(b.store.alive[0] + b.store.dead[0], count);
    assert.equal(b.store.alive[1] + b.store.dead[1], count);
    if (t % 100 === 0) {
      let pairs = 0;
      for (const u of b.store.units)
        if (u.hp > 0 && !u.hero)
          for (const v of b.index.nearby(u.x, u.y, u.stats.radius * 3, u.team))
            if (
              v.id > u.id &&
              v.hp > 0 &&
              Math.hypot(u.x - v.x, u.y - v.y) <
                (u.stats.radius + v.stats.radius) * 0.8
            )
              pairs++;
      overlap.push(pairs);
    }
  }
  samples.sort((a, b) => a - b);
  if (complete)
    assert.ok(
      b.result && b.result.reason !== "timeout",
      `${count} highland did not complete: ${JSON.stringify(b.store.alive)}`,
    );
  rows.push({
    count,
    baseline,
    initial,
    aiMeanMs: complete
      ? undefined
      : samples.reduce((a, b) => a + b, 0) / samples.length,
    aiP95Ms: samples[Math.floor(samples.length * 0.95)],
    overlap,
    stuck: b.store.units.filter(
      (u) => u.hp > 0 && (u.stuck?.attempts ?? 0) >= 3,
    ).length,
    alive: b.store.alive,
    cavalry: b.statistics.cavalry,
    seconds: b.time,
    elapsedMs: performance.now() - started,
    navigationSearches: b.terrain.navigation.searches,
    world: b.terrain.world,
    ...(complete
      ? {
          result: b.result?.reason,
          kills: b.result?.kills,
          dead: b.store.dead,
          guards: b.store.units.filter((u) => u.garrison).length,
        }
      : {}),
  });
  if (complete) console.info(JSON.stringify(rows.at(-1)));
}
const file = `docs/audit-data/v31-${horde ? "horde" : "assault"}-${highland ? "highland-" : ""}${complete ? "complete" : baseline ? "before" : "after"}.json`;
writeFileSync(
  file,
  JSON.stringify(
    {
      rows,
      note: complete
        ? "Full battle with one hero skill request per second; completion and counts only, no timing comparison under shared CPU load"
        : "Node simulation/AI only; no image capture or claimed phone FPS",
    },
    null,
    2,
  ),
);
console.info(JSON.stringify(rows));

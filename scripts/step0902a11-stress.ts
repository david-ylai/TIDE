import assert from "node:assert/strict";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { defaults, deploy } from "../src/idlearmy/trial/plain";
import { automatic, field } from "../src/idlearmy/trial/field";
import { step0902HandoffTrial as before, step0902FocusTrial as next } from "../src/idlearmy/data/v43-tactics";

// Shuffle legal deployment slots, never the roster or update order.
function run(configuration: typeof before, seed: number, blue: number, red: number) {
  let state = seed;
  const map = field("M01");
  function army(side: "left" | "right", soldierCount: number) {
    const roster = defaults(side === "left" ? "blue" : "red").map(f => ({ ...f, soldierCount }));
    const ids = roster.map(f => f.formationId);
    for (let i = ids.length - 1; i > 0; i--) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const j = Math.floor(state / 4294967296 * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    return deploy(roster, side, map, automatic(map, ids, side));
  }
  const b = new ArmyBattle({ configuration, seed, scene: { terrain: "plains" },
    armies: [army("left", blue), army("right", red)], policies: { stopOnElimination: true,
      unitProfile: (_f, _role, _team, base) => { assert(base); return { basePower: 1, stats: base }; } } });
  const units = b.store.units;
  const sizes = [0, 1].map(team => units.filter(u => u.team === team).length);
  const ai: number[] = [], total: number[] = [];
  let impacts = 0;
  b.events.subscribe(e => { if (e.type === "chargeImpact") impacts++; });
  while (b.acceptsCommands && b.tick < 2400) {
    const start = performance.now();
    b.step(true);
    total.push(performance.now() - start);
    ai.push(b.lastAIMilliseconds);
  }
  assert(b.result?.reason === "elimination" && !b.fault && !b.events.diagnostics.failures);
  assert(ai.every(t => Number.isFinite(t) && t >= 0) && ai.some(t => t > 0));
  assert(units.every(u => Number.isFinite(u.x) && Number.isFinite(u.y)));
  const stats = (a: number[]) => {
    a.sort((x, y) => x - y);
    return { median: a[Math.ceil(a.length / 2) - 1], p95: a[Math.ceil(a.length * .95) - 1] };
  };
  return { seed, sizes, version: configuration.version, ticks: b.tick, win: b.result.winnerArmyId,
    impacts, ai: stats(ai), total: stats(total), overBudget: total.filter(t => t > 1000 / b.hz).length };
}

const cases = [[17, 10, 20], [71, 20, 10], [97, 15, 15], [139, 20, 20], [173, 20, 20], [211, 20, 20]];
for (const [i, [seed, blue, red]] of cases.entries()) {
  const pair = (i % 2 ? [next, before] : [before, next]).map(config => run(config, seed, blue, red));
  assert.deepEqual(pair[0].sizes, pair[1].sizes);
  for (const result of pair) console.log(JSON.stringify(result));
}

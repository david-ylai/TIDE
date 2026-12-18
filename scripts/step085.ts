// Run from the project root. Input is the JSONL produced by scripts/step08.ts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as ai from "../src/battle-core/soldier-ai/soldier-ai";
import { ArmyTactics } from "../src/idlearmy/battle/army-tactics";
import { tacticalParameters } from "../src/idlearmy/data/tactical-parameters";
import { prototypeMeleeBehaviors } from "../src/idlearmy/data/prototype-melee";
import { CavalryApproach } from "../src/battle-core/cavalry-approach";
import { RegimentFlanks } from "../src/battle-core/regiment-flanks";
import { Relief } from "../src/battle-core/relief";
import { beginFollow, followStep, nextContact } from "../src/battle-core/charge-follow";
import { createMovementRecovery } from "../src/battle-core/movement-recovery";
import { createLocalTargeting } from "../src/battle-core/local-targeting";
import { createRangedDistance } from "../src/battle-core/ranged-distance";
import { createRangedSupport } from "../src/battle-core/ranged-support";
import { createPikeSupport } from "../src/battle-core/pike-support";
import { pikePocket } from "../src/battle-core/line-pike-support";
import { lineFor, lineOffsets, crowdedChargeFront } from "../src/battle-core/mounted-line";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { cavalryScenario } from "../src/idlearmy/data/c3-scenarios";
import { withBattleRules } from "../src/idlearmy/data/support-scenarios";
import { soldierAIProfiles, step07Trial, step08Trial, v43B1Trial } from "../src/idlearmy/data/v43-tactics";
import { snapshotBattleConfiguration } from "../src/idlearmy/battle/runtime";

// Old and new paths must point to one implementation, never parallel copies.
const aliases = { ArmyTactics, tacticalParameters, prototypeMeleeBehaviors, CavalryApproach, RegimentFlanks,
  Relief, beginFollow, followStep, nextContact, createMovementRecovery, createLocalTargeting, createRangedDistance,
  createRangedSupport, createPikeSupport, pikePocket, lineFor, lineOffsets, crowdedChargeFront };
for (const k of Object.keys(aliases) as (keyof typeof aliases)[]) assert.equal(aliases[k], ai[k], k);
assert.equal(v43B1Trial.rules.soldierAI, undefined);
assert.equal(step07Trial.version, "v43-soldiers-1-111111");
assert.equal(step08Trial.version, "v43-soldiers-2-111111");
assert.deepEqual(soldierAIProfiles.map(p => p.rules.soldierAI), ai.soldierPresets);
assert.deepEqual(step08Trial.rules.soldierAI, ai.integratedPreset);
assert(Object.isFrozen(step08Trial.rules.soldierAI?.impact));
const invalid = { ...ai.integratedPreset, impact: { ...ai.chargeImpact, ticks: 7 } };
assert.throws(() => snapshotBattleConfiguration({
  ...step08Trial, rules: { ...step08Trial.rules, soldierAI: invalid },
}), /rules.soldierAI.impact/);

// Interleave two battles using identical squad IDs and one shared rule version.
// Both must reproduce the isolated run even with different start times.
function replay() {
  return new ScenarioBattle(withBattleRules(cavalryScenario("K2"), step08Trial));
}
function state(scene: ScenarioBattle) {
  assert(scene.advance());
  return scene.battle.store.units.map(u => [u.x,u.y,u.hp,u.target,u.attackAt,u.chargeSpent]);
}
const reference = replay(), a = replay(), b = replay();
try {
  const isolated = Array.from({ length: 90 }, () => state(reference));
  for (let i=0; i<110; i++) {
    if (i<90) assert.deepEqual(state(a), isolated[i]);
    if (i>=20) assert.deepEqual(state(b), isolated[i-20]);
  }
} finally {
  for (const battle of [reference,a,b]) battle.dispose();
}

const lines = (file: string) => readFileSync(file,"utf8").trim().split(/\r?\n/);
const [header, ...rows] = lines("docs/dev-control/IDLEARMY_STEP08.csv");
const fields = header.split(",").slice(1);
const detailed = new Map(lines("docs/dev-control/IDLEARMY_STEP085.csv").slice(1).map(line => {
  const [key,digest] = line.split(",");
  return [key,digest] as const;
}));
assert.equal(detailed.size,32);
function compare(path: string, step: number) {
  const expected = new Map(rows.filter(line => line.startsWith(step+",")).map(line => {
    const [,key,...values] = line.split(",");
    return [key,[key,...values]] as const;
  }));
  assert.equal(expected.size,32);
  for (const line of lines(path)) {
    const result = JSON.parse(line);
    const key = result.name;
    assert.deepEqual(fields.map(field => String(result[field])), expected.get(key), key);
    if (step === 8) {
      assert(detailed.has(key));
      assert.equal(result.detail, detailed.get(key), key+" detailed trace");
    }
    expected.delete(key);
  }
  assert.equal(expected.size,0,"Missing cases: "+[...expected.keys()].join(","));
}
assert(process.argv[2] && process.argv[3], "Supply STEP 08 and STEP 07 JSONL paths");
compare(process.argv[2],8);
compare(process.argv[3],7);
console.log("STEP 08.5 passed: imports, profiles, battle isolation, 32 detailed traces, 64 scenario checks.");

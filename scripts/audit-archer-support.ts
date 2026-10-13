import assert from "node:assert/strict";
import { BattleEngine } from "../src/expedition/battle/engine";
import { expeditionBalance as B, troops } from "../src/expedition/data/balance";
import { trialSetup } from "../src/expedition/trials/setup";

const rows = [];
for (const formation of ["standard", "shieldWall", "archerGuard"] as const) {
  const battle = new BattleEngine({
    ...trialSetup("A", "warrior", 1, { showcase: true, loadout: "line" }),
    formation,
  });
  let firstMelee: number | null = null;
  let firstArrow: number | null = null;
  let archerDamage = 0;
  const shooters = new Set<number>();
  battle.events.subscribe((e) => {
    if (
      e.type !== "damage" ||
      !e.observation ||
      e.observation.source.team !== 0 ||
      e.observation.source.hero
    )
      return;
    if (e.observation.source.kind === "archer") {
      firstArrow ??= e.time;
      archerDamage += e.observation.damage;
      shooters.add(e.sourceId!);
    } else firstMelee ??= e.time;
  });
  for (let tick = 0; tick < B.hz * 12 && !battle.result; tick++) battle.step();
  assert.notEqual(firstMelee, null);
  assert.notEqual(firstArrow, null);
  assert.ok(firstArrow! - firstMelee! < 4);
  assert.ok(shooters.size >= 12);
  assert.equal(battle.store.units.length, 205);
  rows.push({
    formation,
    firstMelee,
    firstArrow,
    delay: firstArrow! - firstMelee!,
    shooters: shooters.size,
    archerDamage,
    seconds: battle.time,
    logicalBodies: battle.store.units.length,
  });
}
console.log(
  JSON.stringify(
    {
      fixture:
        "Unmodified showcase A, line loadout, warrior, seed 1, no skills",
      archerStats: troops.archer,
      rows,
    },
    null,
    2,
  ),
);

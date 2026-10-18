import { readFileSync, writeFileSync } from "node:fs";
import { BattleEngine } from "../src/expedition/battle/engine";
import { battleSetup } from "../src/expedition/campaign/progress";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";
import type { Soldier } from "../src/expedition/model";

const p = migrateExpeditionSave(
    JSON.parse(
      readFileSync(
        process.argv[2] ?? "docs/audit-data/v31-ranger-checkpoint.json",
        "utf8",
      ),
    ),
  ),
  b = new BattleEngine(battleSetup(p.run!));
const point = (u: Soldier) => ({
  id: u.id,
  team: u.team,
  kind: u.kind,
  x: u.x,
  y: u.y,
  hp: u.hp,
  target: u.target,
  slot: [
    (b.squads[u.squad]?.x ?? 0) + u.slotX,
    (b.squads[u.squad]?.y ?? 0) + u.slotY,
  ],
  stuck: u.stuck,
  intent: u.movementIntent,
  range: b.terrain.attackRange(u),
});
for (let tick = 0; tick < 3601 && !b.result; tick++) {
  b.step();
  if (tick % 20 === 0) b.useSkill();
  if (tick % 400 === 0)
    console.info(
      JSON.stringify({
        seconds: b.time,
        alive: b.store.alive,
        damage: b.statistics.damage,
      }),
    );
}
const enemies = b.store.units.filter((u) => u.team === 1 && u.hp > 0),
  report = {
    stage: p.run!.stage + 1,
    result: b.result?.reason,
    seconds: b.time,
    alive: b.store.alive,
    anchors: b.formation.anchors,
    enemies: enemies.slice(0, 20).map((u) => ({
      enemy: point(u),
      nearest: (() => {
        const v = b.index.nearest(u, 5000);
        return v ? point(v) : null;
      })(),
    })),
    friends: b.store.units
      .filter((u) => u.team === 0 && u.hp > 0)
      .filter((_, i) => i % 25 === 0)
      .map(point),
  };
writeFileSync(
  process.argv[3] ?? "docs/audit-data/v31-horde-checkpoint-replay.json",
  JSON.stringify(report, null, 2),
);
console.info(JSON.stringify(report));

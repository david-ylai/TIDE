import { createHash } from "node:crypto";
import { BattleEngine } from "../src/expedition/battle/engine";
import type { BattleSetup } from "../src/expedition/model";
import { ArmyBattle } from "../src/idlearmy/battle/army-battle";
import { sandboxSetup } from "../src/idlearmy/data/sandbox";

const compareLegacy = process.argv.includes("--compare-legacy-events");
const additionalFacts = new Set([
  "attackStarted", "attackHit", "attackCancelled", "battleSettled", "armySkillCast", "armySkillHit",
]);
const expedition: BattleSetup = {
  roster: (["infantry", "spearman", "archer", "cavalry"] as const).flatMap((kind, group) =>
    Array.from({ length: 10 }, (_, rank) => ({
      id: group * 10 + rank,
      kind,
      wounded: false,
    })),
  ),
  enemies: [{ kind: "infantry", count: 25 }, { kind: "archer", count: 12 }],
  hero: "warrior",
  terrain: "plains",
  bonuses: { health: 0, damage: 0, income: 0 },
  enemyScale: 0.75,
  seed: 502,
};

export function trace(battle: BattleEngine | ArmyBattle, limit = 3600) {
  const hash = createHash("sha256");
  const counts: Record<string, number> = {};
  const strikes = [0, 0];
  let damage = 0;
  battle.events.subscribe((fact) => {
    if (compareLegacy && (additionalFacts.has(fact.type) ||
        ("reason" in fact && fact.reason === "battleSettled"))) return;
    const event = Object.fromEntries(Object.entries(fact).filter(([key]) =>
      key !== "eventId" && key !== "sessionId" &&
        (!compareLegacy || (key !== "sequence" && key !== "attackId")),
    ));
    hash.update(JSON.stringify(event) + "\n");
    counts[fact.type] = (counts[fact.type] ?? 0) + 1;
    if (fact.type === "damage") damage += fact.amount;
  });
  battle.combat.observeAttackStart = (source, target, distance, reach) => {
    strikes[source.team]++;
    hash.update(JSON.stringify([battle.tick, source.id, target.id, distance, reach]) + "\n");
  };
  for (let i = 0; i < limit && !battle.result; i++) {
    battle.step();
    hash.update(JSON.stringify(battle.store.units.map((u) =>
      [u.id, u.hp, u.x, u.y, u.heading, u.state, u.target])) + "\n");
    if (compareLegacy) hash.update(JSON.stringify({
      attacks: battle.store.units.map((u) => [u.attackAt, u.attackStarted, u.attackTarget, u.cooldown]),
      impacts: battle.combat.impacts,
      result: battle.result,
    }, (key, field) => key === "sessionId" || key === "attackId" ? undefined : field) + "\n");
  }
  return {
    ticks: battle.tick, strikes, counts, damage, alive: battle.store.alive,
    dead: battle.store.dead, outcome: battle.result, traceSha256: hash.digest("hex"),
  };
}

console.log(JSON.stringify({
  expedition: trace(new BattleEngine(expedition)),
  idlearmy: trace(new ArmyBattle(sandboxSetup("contact"))),
  timeLimit: trace(new ArmyBattle(sandboxSetup("timeLimit"))),
}, null, 2));

import { readFileSync, writeFileSync } from "node:fs";
import { BattleEngine } from "../src/expedition/battle/engine";
import {
  battleSetup,
  beginBattle,
  settleBattle,
  nextStage,
  newProgress,
  newRegimentRun,
} from "../src/expedition/campaign/progress";
import {
  addRegimentMembers,
  buyRegiment,
  moveRegiment,
  unlockedSlots,
} from "../src/expedition/campaign/regiments";
import { availableNodes, enterRoute } from "../src/expedition/campaign/routes";
import { selectRunUpgrade } from "../src/expedition/campaign/rewards";
import { migrateExpeditionSave } from "../src/expedition/platform/storage";
import { unitKinds } from "../src/expedition/model";

// Resume an authentic prepared save; purchases, rewards and victories use live campaign actions.
const fresh = process.argv[2] === "--new-ranger";
const progress = fresh
  ? newProgress()
  : migrateExpeditionSave(
      JSON.parse(
        readFileSync(
          process.argv[2] ?? "docs/audit-data/v31-ranger-checkpoint.json",
          "utf8",
        ),
      ),
    );
if (fresh)
  progress.run = newRegimentRun(progress.profile, "ranger", "v31-ranger");
const run = progress.run!;
const prefix = `docs/audit-data/v31-${run.hero}-${fresh ? "fresh-" : ""}stage-`;
const target =
  run.hero === "warrior"
    ? { infantry: 0.3, spearman: 0.2, archer: 0.45, cavalry: 0.05 }
    : { infantry: 0.4, spearman: 0.2, archer: 0.35, cavalry: 0.05 };
while (run.stage < 15) {
  for (let step = 0; step < 3000; step++) {
    const kinds = [...unitKinds].sort(
      (a, b) =>
        run.roster.filter((s) => s.kind === a).length / run.roster.length -
        target[a] -
        (run.roster.filter((s) => s.kind === b).length / run.roster.length -
          target[b]),
    );
    let changed = false;
    for (const kind of kinds) {
      if (kind === "cavalry" && run.stage < 4) continue;
      const group = run.regiments!.find(
        (g) => g.kind === kind && g.memberSoldierIds.length < 50,
      );
      if (
        group
          ? addRegimentMembers(run, group.regimentId)
          : buyRegiment(run, kind)
      ) {
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  const free = new Set(unlockedSlots(run));
  for (const kind of ["infantry", "spearman", "archer", "cavalry"] as const)
    for (const group of run.regiments!.filter((g) => g.kind === kind)) {
      const score = (slot: number) =>
        Math.abs(Math.floor(slot / 10) - (kind === "archer" ? 1 : 0)) * 100 +
        (kind === "cavalry" ? -1 : 1) * Math.abs((slot % 10) - 4.5);
      const slot = [...free].sort((a, b) => score(a) - score(b) || a - b)[0];
      moveRegiment(run, group.regimentId, slot);
      free.delete(slot);
    }
  const stage = run.stage;
  writeFileSync(
    `${prefix}${stage + 1}-prepared.json`,
    JSON.stringify(progress),
  );
  const battle = new BattleEngine(battleSetup(run));
  beginBattle(run);
  const samples = [];
  for (let tick = 0; tick < 3601 && !battle.result; tick++) {
    battle.step();
    if (tick % 20 === 0) battle.useSkill();
    if (tick % 400 === 0) {
      const live = battle.store.units.filter((u) => u.hp > 0);
      const sample = {
        seconds: battle.time,
        alive: [...battle.store.alive],
        anchors: structuredClone(battle.formation.anchors),
        units: live
          .filter((u, i) => u.team === 1 || i % 50 === 0)
          .map((u) => ({
            id: u.id,
            team: u.team,
            kind: u.kind,
            x: u.x,
            y: u.y,
            hp: u.hp,
            target: u.target,
            squad: u.squad,
            slot: [
              battle.squads[u.squad]?.x + u.slotX,
              battle.squads[u.squad]?.y + u.slotY,
            ],
            intent: u.movementIntent,
            stuck: u.stuck,
            attackAt: u.attackAt,
            home: battle.squads[u.squad]?.home,
          })),
      };
      if (battle.time > 100) samples.push(sample);
      console.info(
        JSON.stringify({
          stage: stage + 1,
          seconds: battle.time,
          alive: battle.store.alive,
        }),
      );
    }
  }
  writeFileSync(
    `${prefix}${stage + 1}-replay.json`,
    JSON.stringify({
      result: battle.result?.reason,
      seconds: battle.time,
      alive: battle.store.alive,
      samples,
    }),
  );
  console.info(
    JSON.stringify({
      stage: stage + 1,
      result: battle.result?.reason,
      seconds: battle.time,
      alive: battle.store.alive,
    }),
  );
  if (battle.result?.reason !== "victory")
    throw new Error(`Stage ${stage + 1}: ${battle.result?.reason}`);
  settleBattle(progress, battle.result);
  if (!nextStage(run)) break;
  const offer = run.pendingOffer!;
  selectRunUpgrade(run, offer.offerId, offer.candidates[stage % 3]);
  const choices = availableNodes(run);
  const selected =
    choices.find((n) => n.terrainId === "plains") ??
    choices.find((n) => n.terrainId === "highland") ??
    choices[0];
  enterRoute(run, selected.nodeId);
}

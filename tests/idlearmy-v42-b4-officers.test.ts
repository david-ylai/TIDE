import { expect, it } from "vitest";
import type { BattleScenario } from "../src/idlearmy/battle/scenario";
import { ScenarioBattle } from "../src/idlearmy/battle/scenario-battle";
import { b4Scenario } from "../src/idlearmy/data/b4-scenarios";

const forcedAt = 65;
function officerTrace(input: BattleScenario, forced: boolean) {
  const [own] = input.armies;
  const formationId = own.progress.formations[0].id;
  const commands = forced ? [{ type: "officerDown", tick: forcedAt, armyId: own.progress.id,
    formationId, expectedAccepted: true } as const] : input.commands;
  const session = new ScenarioBattle({ ...input, commands }), b = session.battle;
  const formation = b.armies[0].formations[0], officer = formation.officer, soldiers = formation.soldiers;
  const related = new Set(soldiers.map(u => u.id));
  const starting = soldiers.map(u => ({ stats: { ...u.stats }, regiment: u.regimentId, id: u.id }));
  let death = 0;
  const samples: { tick: number; id: number; target: number; intent: string; wait: string; hp: number }[] = [];
  const commandsAt: { tick: number; mode: "officer" | "fallback"; coordinating?: boolean;
    target?: number; waiting: boolean; destination: { x: number; y: number }; flank?: number }[] = [];
  const events: { tick: number; type: string; id: number; target: number | null }[] = [];
  b.events.subscribe(e => {
    if (e.sourceId !== null && related.has(e.sourceId) &&
      ["attackStarted", "attackHit"].includes(e.type) && (e.type !== "attackHit" || e.amount > 0)) {
      events.push({ tick: b.tick, type: e.type, id: e.sourceId, target: e.targetId });
    }
  });
  while (b.tick < 360 && b.acceptsCommands) {
    session.advance();
    if (officer.hp <= 0 && !death) death = b.tick;
    if ((b.tick <= 100 || death && b.tick <= death + 45) && b.tick % 5 === 0) {
      const command = b.regimentalFormation.commands.get(officer.regimentId!)!;
      const orders = new Map((b.describeContactLine() ?? []).map(order => [order.id, order]));
      commandsAt.push({ tick: b.tick, mode: formation.commandMode, coordinating: command.coordinating, target: command.targetSquad,
        waiting: command.waiting, destination: command.destination, flank: command.flankManeuver?.side });
      for (const u of soldiers) if (u.hp > 0) samples.push({ tick: b.tick, id: u.id, target: u.target,
        hp: u.hp, intent: u.movementIntent, wait: u.movementWait ?? orders.get(u.id)?.reason ?? "" });
    }
  }
  expect(soldiers.map(u => ({ stats: { ...u.stats }, regiment: u.regimentId, id: u.id }))).toEqual(starting);
  const before = events.filter(e => e.tick < death && e.type === "attackHit");
  const after = events.filter(e => e.tick >= death && e.tick <= death + 80 && e.type === "attackHit");
  const beforeIds = new Set(before.map(e => e.id)), afterIds = new Set(after.map(e => e.id));
  const result = { tick: b.tick, officer: officer.id, death, before: before.length, after: after.length,
    continued: [...afterIds].filter(id => beforeIds.has(id)).length,
    fightersAfter: afterIds.size, samples, commandsAt, events };
  session.dispose();
  return result;
}

it.each([true, false])("B.4-3 preserves independent soldiers and coordination after officer loss (test order=%s)", forced => {
  const key = forced ? "reinforce" : "A";
  const old = officerTrace(b4Scenario(key, "density"), forced);
  const next = officerTrace(b4Scenario(key, "command"), forced);
  console.info("B4_OFFICER", forced, JSON.stringify([old, next]));
  expect(next.death).toBeGreaterThan(0);
  expect(next.death).toBe(old.death);
  expect(next.before).toBeGreaterThan(0);
  expect(next.events.filter(e => e.tick < next.death)).toEqual(old.events.filter(e => e.tick < old.death));
  const coordinated = next.commandsAt.filter(p => p.tick > next.death && p.mode === "fallback");
  expect(coordinated.length).toBeGreaterThan(1);
  expect(coordinated.every(p => p.coordinating)).toBe(true);
  expect(old.commandsAt.some(p => p.tick > old.death && p.mode === "fallback" && !p.coordinating)).toBe(true);
  expect(next.continued).toBeGreaterThanOrEqual(8);
  expect(next.fightersAfter).toBeGreaterThanOrEqual(12);
  expect(next.after).toBeGreaterThan(30);
});

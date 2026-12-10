import type { ArmyBattle } from "../../src/idlearmy/battle/army-battle";
import { prototypeWorld } from "../../src/idlearmy/data/prototype-terrain";
import { sandboxSetup } from "../../src/idlearmy/data/sandbox";
import { expect } from "vitest";

export function contactSetup() {
  const setup = sandboxSetup("contact");
  return { ...setup, scene: { ...setup.scene, world: { ...prototypeWorld } } };
}

export function snapshot(battle: ArmyBattle): string {
  // Exclude only session identity; event order and payloads stay in the comparison.
  return JSON.stringify({
    tick: battle.tick,
    time: battle.time,
    units: battle.store.units,
    squads: battle.squads,
    commands: battle.regimentalFormation.commands,
    impacts: battle.combat.impacts,
    gameplay: battle.events.gameplay,
    presentation: battle.events.presentation,
    alive: battle.store.alive,
    dead: battle.store.dead,
    statistics: battle.statistics,
    powers: battle.powers,
    result: battle.result,
  }, (key, value: unknown) =>
    key === "sessionId" || key === "eventId" ? undefined :
      value instanceof Map || value instanceof Set ? [...value] : value);
}

export function compareSnapshot(actual: string, expected: string, label: string): void {
  // Preserve diagnostic details without diffing every matching tick.
  if (actual !== expected) expect(JSON.parse(actual), label).toEqual(JSON.parse(expected));
}

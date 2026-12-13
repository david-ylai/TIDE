import type { ArmyBattle } from "./army-battle";

/** Detached diagnostic data, built only when explicitly requested. */
export function describeBattle(battle: ArmyBattle) {
  return structuredClone({
    tick: battle.tick,
    seconds: battle.tick / battle.hz,
    armies: battle.armies.map(army => ({
      id: army.id, side: army.side, alive: battle.store.alive[army.side], dead: battle.store.dead[army.side],
      formations: army.formations.map(f => ({ ...f.progress, officerId: f.officer.id, command: f.commandMode })),
    })),
    formations: battle.squads.map(squad => ({
      id: squad.regimentId, center: { x: squad.x, y: squad.y }, kind: squad.kind,
      members: squad.members, slots: squad.slots ?? squad.deploymentSlots,
      command: squad.regimentId ? battle.regimentalFormation.commands.get(squad.regimentId) : undefined,
    })),
    sharedRoutes: battle.terrain.navigation.debugRoutes(),
    contactLine: battle.describeContactLine(),
    ...(battle.terrain.passages ? { passageOrders: [...battle.terrain.passages.goals] } : {}),
    units: battle.store.units.map(unit => ({
      id: unit.id, armyId: unit.armyId, formationId: unit.formationId, role: unit.role,
      ...(unit.archetypeId ? {archetypeId:unit.archetypeId} : {}),
      x: unit.x, y: unit.y, heading: unit.heading, radius: unit.stats.radius,
      hp: unit.hp, maxHp: unit.stats.hp, state: unit.state, target: unit.target,
      attackTarget: unit.attackTarget, attackAt: unit.attackAt, cooldown: unit.cooldown,
      motion: unit.movementIntent, movementWait: unit.movementWait,
      actualDisplacement: { x: unit.x - unit.prevX, y: unit.y - unit.prevY },
      ...(unit.kind === "cavalry" ? { charge: { distance: unit.chargeDistance,
        armed: !!unit.chargeArmed, spent: !!unit.chargeSpent } } : {}),
    })),
  });
}

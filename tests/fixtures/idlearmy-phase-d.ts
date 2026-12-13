import { ScenarioBattle } from "../../src/idlearmy/battle/scenario-battle";
import type { BattleScenario } from "../../src/idlearmy/battle/scenario";

/** Diagnostics only: sampling is outside the measured simulation step. */
export function observeRhythm(input: BattleScenario, limit = 2400) {
  const session = new ScenarioBattle(input), b = session.battle;
  const hitIds = [new Set<number>(), new Set<number>()], lastHit = new Map<number, number>();
  const firstByFormation: Record<string, number> = {}, damageByFormation: Record<string, number> = {};
  const samples: object[] = [], durations: number[] = [];
  let firstHit = 0, lastDamage = 0, maxQuiet = 0, damage = 0, terrainViolations = 0;
  b.events.subscribe(event => {
    if (event.type !== "damage" || !event.observation || event.amount <= 0) return;
    const source = b.store.require(event.sourceId!);
    const key = `${source.team}:${source.formationId}`;
    firstHit ||= event.tick;
    maxQuiet = Math.max(maxQuiet, event.tick - lastDamage);
    lastDamage = event.tick;
    damage += event.amount;
    lastHit.set(source.id, event.tick);
    hitIds[source.team].add(source.id);
    firstByFormation[key] ??= event.tick;
    damageByFormation[key] = (damageByFormation[key] ?? 0) + event.amount;
  });
  while (b.acceptsCommands && b.tick < limit) {
    session.advance(true);
    durations.push(session.lastTickMs!);
    for (const u of b.store.units) if (u.hp > 0 && !b.terrain.canMove({x:u.prevX,y:u.prevY},u,u.stats.radius))
      terrainViolations++;
    if (b.tick % 20 !== 0) continue;
    const alive = b.store.units.filter(u => u.hp > 0);
    const attacking = alive.filter(u => b.time < u.attackAt || b.tick - (lastHit.get(u.id) ?? -100) <= 20).length;
    const moving = alive.filter(u => Math.hypot(u.x-u.prevX,u.y-u.prevY) > .05).length;
    // Independent range/terrain opportunity screen, not the AI's reserve/blocked label.
    const idleCandidates = alive.filter(u => !u.moving && u.attackAt < 0 && u.cooldown <= b.time &&
      alive.some(v => v.team !== u.team && Math.hypot(v.x-u.x,v.y-u.y) <= b.terrain.attackRange(u)+v.stats.radius &&
        b.terrain.canAttack(u,v,u.kind==="archer"))).map(u => u.id);
    samples.push({tick:b.tick,alive:b.store.alive.slice(),dead:b.store.dead.slice(),
      attacking,moving,idleCandidates,power:b.powers,damage:Math.round(damage)});
  }
  maxQuiet = Math.max(maxQuiet, b.tick-lastDamage);
  const summary = session.summary();
  const inputReplay = session.replayRecord().input;
  const finalState = b.store.units.map(u => [u.id,u.x,u.y,u.heading,u.hp,u.target,u.cooldown,u.attackAt]);
  const sorted = durations.slice().sort((a,c)=>a-c);
  const result = {initial: b.store.units.length,firstHit,firstByFormation,damageByFormation,
    participants:hitIds.map(ids=>ids.size),maxQuietTicks:maxQuiet,terrainViolations,
    meanMs:durations.reduce((a,c)=>a+c,0)/durations.length,p95Ms:sorted[Math.floor(sorted.length*.95)],
    maxMs:sorted.at(-1),samples,summary,inputReplay,finalState};
  session.dispose();
  return result;
}

import type { Point, Soldier, Squad } from "../domain";
import { pressureLegClear } from "../frontage-pressure";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";

type Gap = NonNullable<NonNullable<Soldier["bowTrail"]>["gap"]>;
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);

// Plan from the same pre-move snapshot. Claims are waypoints, never attack rights.
export function bowGaps(groups: readonly (Point & { squad: Squad; living: Soldier[] })[],
  firing: Set<number>, terrain: BattleTerrain, index: SpatialIndex, time: number, dt: number,
  soft: number, nearest: (u: Soldier, range: number) => Soldier | undefined,
  get: (id: number) => Soldier | undefined, unavailable: (u: Soldier) => boolean) {
  const result = new Map<number, Gap>();
  for (const group of groups) {
    const { squad, living } = group;
    if (!firing.has(squad.id)) {
      if (squad.kind === "archer") for (const u of living) if (u.bowTrail) {
        u.bowTrail.stalled = 0;
        u.bowTrail.gap = undefined;
      }
      continue;
    }
    const choices: { unit: Soldier; gap: Gap; score: number }[] = [];
    const slots = squad.slots ?? [];
    const span = Math.max(0,...slots.map(p=>p.x)) - Math.min(0,...slots.map(p=>p.x));
    for (const unit of living) {
      const trail = unit.bowTrail;
      if (!trail || unit.garrison || unit.attackAt >= 0 || time < unit.cooldown || unavailable(unit)) continue;
      const wait = unit.movementWait === "body" ? (trail.stalled ?? 0) + dt :
        unit.movementWait === "turn" ? trail.stalled ?? 0 : 0;
      trail.stalled = wait;
      const held = trail.gap;
      trail.gap = undefined;
      const small = living.length <= 3;
      if (!held && wait + 1e-8 < (small ? dt : .15)) continue;
      const r = unit.stats.radius, reach = terrain.attackRange(unit);
      const wide = small || !!held || wait + 1e-8 >= .4;
      const foe = nearest(unit, reach + (wide ? 4 : 2)*r);
      if (!foe || distance(unit,foe) <= reach + foe.stats.radius) continue;
      const bearing = Math.atan2(foe.y-unit.y,foe.x-unit.x);
      const lateral = (p: Point) => Math.abs((p.y-group.y)*Math.cos(bearing)-(p.x-group.x)*Math.sin(bearing));
      const bound = Math.max(lateral(unit), (span+2*r)*(wide ? .75 : .5));
      const stride = dt * unit.stats.speed * terrain.sample(unit.x,unit.y).speed;
      // Reserve a reachable firing position, not just the next clear stride.
      const limit = reach + foe.stats.radius;
      const offer = (p: Point, priority: number, until = time+.3) => {
        const travel = distance(unit,p), gain = distance(unit,foe)-distance(p,foe);
        if (travel < .1 || travel > (until-time)*stride/dt + 1e-6 || distance(p,foe) > limit || lateral(p)>bound ||
            !pressureLegClear(unit,unit,p,terrain,index,soft)) return;
        choices.push({ unit, gap:{ x:p.x, y:p.y, until, enemy:foe.id },
          score:priority + travel/stride + 2*(1-gain/travel) });
      };
      if (held && held.until > time && held.enemy === foe.id && unit.movementWait !== "body")
        offer(held,-100,held.until);
      if (wait + 1e-8 < (small ? dt : .15)) continue;
      // Only a nearby, forward, currently empty casualty position can be reused.
      for (const id of squad.members) {
        const fallen = get(id);
        if (fallen && fallen.hp <= 0 && distance(unit,fallen) <= .3*stride/dt) offer(fallen,-30);
      }
      // A clear direct approach already belongs to the existing formation controller.
      const d = distance(unit,foe);
      const direct = { x:unit.x+Math.cos(bearing)*(d-limit+.05), y:unit.y+Math.sin(bearing)*(d-limit+.05) };
      if (pressureLegClear(unit,unit,direct,terrain,index,soft)) continue;
      for (const offset of wide ? [.45,-.45,.9,-.9,1.2,-1.2,1.35,-1.35] : [.45,-.45,.9,-.9,1.2,-1.2]) {
        const a = bearing+offset;
        // First intersection of this ray and the legal range circle.
        const cross = d*Math.sin(offset);
        if (Math.abs(cross) >= limit) continue;
        const length = Math.max(stride, d*Math.cos(offset) - Math.sqrt(limit*limit-cross*cross) + .05);
        offer({ x:unit.x+length*Math.cos(a), y:unit.y+length*Math.sin(a) },0);
      }
    }
    const claimed: Gap[] = [];
    choices.sort((a,b)=>a.score-b.score || a.unit.id-b.unit.id);
    for (const {unit,gap} of choices) {
      if (result.has(unit.id) || claimed.some(p=>distance(p,gap)<2*unit.stats.radius*soft)) continue;
      result.set(unit.id,gap);
      claimed.push(gap);
    }
  }
  return result;
}

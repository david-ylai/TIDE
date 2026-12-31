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
  get: (id: number) => Soldier | undefined, unavailable: (u: Soldier) => boolean, preview = false, ranks = false) {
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
      const stuck = wait + 1e-8 >= (small ? dt : .15);
      const early = preview && !ranks && !held && !small && unit.moving && trail.points.length >= 6;
      if (!held && !stuck && !early) continue;
      const r = unit.stats.radius, reach = terrain.attackRange(unit);
      const wide = small || !!held || wait + 1e-8 >= .4;
      const foe = nearest(unit, reach + (wide ? 4 : 2)*r);
      if (!foe || distance(unit,foe) <= reach + foe.stats.radius) continue;
      const bearing = Math.atan2(foe.y-unit.y,foe.x-unit.x);
      const lateral = (p: Point) => Math.abs((p.y-group.y)*Math.cos(bearing)-(p.x-group.x)*Math.sin(bearing));
      const bound = ranks && small ? Infinity : Math.max(lateral(unit), (span+2*r)*(wide ? .75 : .5));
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
      if (!stuck && !early) continue;
      // Only a nearby, forward, currently empty casualty position can be reused.
      if (stuck) for (const id of squad.members) {
        const fallen = get(id);
        if (fallen && fallen.hp <= 0 && distance(unit,fallen) <= .3*stride/dt) offer(fallen,-30);
      }
      // A clear direct approach already belongs to the existing formation controller.
      const d = distance(unit,foe);
      const direct = { x:unit.x+Math.cos(bearing)*(d-limit+.05), y:unit.y+Math.sin(bearing)*(d-limit+.05) };
      if (preview && !small) {
        // Only route around a firing teammate projected onto the remaining
        // approach. Transient traffic still uses normal formation movement.
        const forward = { x:Math.cos(bearing), y:Math.sin(bearing) };
        const travel = unit.intendedTravel;
        if (early && (!travel || travel.x*forward.x + travel.y*forward.y <= 0)) continue;
        if (!living.some(v => {
          if (v===unit || v.moving || v.attackAt < 0 || v.attackTarget !== foe.id) return false;
          const dx=v.x-unit.x, dy=v.y-unit.y;
          const along=dx*forward.x+dy*forward.y;
          const clearance=(r+v.stats.radius)*soft;
          const across = dx*forward.y-dy*forward.x;
          return along>0 &&
            Math.hypot(across, Math.max(0,along-(d-limit+.05))) < clearance;
        })) continue;
      }
      if (pressureLegClear(unit,unit,direct,terrain,index,soft)) continue;
      for (const offset of wide ? [.45,-.45,.9,-.9,1.2,-1.2,1.35,-1.35] : [.45,-.45,.9,-.9,1.2,-1.2]) {
        const a = bearing+offset;
        // First intersection of this ray and the legal range circle.
        const cross = d*Math.sin(offset);
        if (Math.abs(cross) >= limit) continue;
        const length = Math.max(stride, d*Math.cos(offset) - Math.sqrt(limit*limit-cross*cross) + .05);
        offer({ x:unit.x+length*Math.cos(a), y:unit.y+length*Math.sin(a) },early ? 10 : 0);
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

import type { Soldier } from "../domain";
import type { BattleRules } from "../rules";
import type { SpatialIndex } from "../spatial-index";
import type { BattleTerrain } from "../terrain";
import { angleDelta } from "../movement-policy";

export function beginFollow(u: Soldier, first: Soldier, tick: number, rules: BattleRules, attackId?: number) {
  const hit = rules.soldierAI?.impact;
  if (!hit || !rules.cavalryTrial) return;
  u.followThrough = { first:first.id, heading:u.heading, until:tick+hit.ticks, attackId,
    remaining:u.stats.speed*(1+rules.cavalryTrial.speedGain)*hit.ticks/rules.balance.hz };
}

// Advance only to the earliest body on the original ray. A living first
// victim can obstruct the path just like a friendly soldier.
export function followStep(u: Soldier, tick: number, rules: BattleRules, terrain: BattleTerrain, index: SpatialIndex,
  authorize?: () => boolean) {
  const run = u.followThrough, cfg = rules.cavalryTrial;
  if (!run || !cfg || tick > run.until || terrain.passages?.squads.has(u.squad) ||
      Math.abs(angleDelta(u.heading,run.heading)) > rules.charge.maxTurn) return false;
  const ground = terrain.sample(u.x,u.y);
  if (!ground.charge) return false;
  const dx = Math.sin(run.heading), dy = -Math.cos(run.heading);
  let step = Math.min(run.remaining,u.stats.speed*(1+cfg.speedGain)*ground.speed/rules.balance.hz);
  for (const team of [0,1] as const) {
    for (const v of index.nearby(u.x,u.y,step+u.stats.radius+rules.balance.collisionBroadphaseRadius,team)) {
      if (v === u || v.hp <= 0) continue;
      const x=v.x-u.x, y=v.y-u.y, along=x*dx+y*dy;
      if (along <= 0) continue;
      const radius=team===u.team ? (terrain.friendlyRadius(u)+terrain.friendlyRadius(v))*rules.balance.softCollision :
        (u.stats.radius+v.stats.radius)*terrain.opposingPathScale;
      const disc=radius*radius-(x*dy-y*dx)**2;
      if (disc > 0) step=Math.min(step,along-Math.sqrt(disc));
    }
  }
  const next={x:u.x+dx*step,y:u.y+dy*step};
  if (step <= rules.balance.motionThreshold || !terrain.canMove(u,next,u.stats.radius) ||
      !terrain.sample(next.x,next.y).charge) return false;
  if (authorize && !authorize()) return false;
  u.facing=run.heading;
  u.moving=true;
  u.movementIntent="engaging";
  u.intendedTravel={x:dx*step,y:dy*step};
  u.x=next.x;
  u.y=next.y;
  run.remaining-=step;
  return true;
}

// Recheck contact after the collision solver. The sweep is bounded by
// actual forward travel, never by the entire unused continuation budget.
export function nextContact(u: Soldier, index: SpatialIndex, terrain: BattleTerrain, rules: BattleRules) {
  const run=u.followThrough!, dx=Math.sin(run.heading),dy=-Math.cos(run.heading);
  const actual=(u.x-u.prevX)*dx+(u.y-u.prevY)*dy;
  const intent=u.intendedTravel;
  const travel=rules.soldierAI?.momentumImpact ?
    Math.min(actual,intent?intent.x*dx+intent.y*dy:0) : actual;
  if (!u.moving || travel <= 0 || !terrain.sample(u.x,u.y).charge) {
    u.followThrough=undefined;
    return;
  }
  let best: Soldier|undefined, at=Infinity;
  const margin=rules.cavalryTrial!.contactMargin;
  for (const v of index.nearby(u.x,u.y,u.stats.radius+margin+rules.balance.collisionBroadphaseRadius,u.team===0?1:0)) {
    // The first victim still blocks the physical sweep in followStep, but
    // its larger attack margin must not conceal a distinct second contact.
    if(rules.soldierAI?.momentumImpact && v.id===run.first)continue;
    const x=v.x-u.prevX,y=v.y-u.prevY, along=x*dx+y*dy;
    const radius=u.stats.radius+v.stats.radius+margin;
    const disc=radius*radius-(x*dy-y*dx)**2;
    if (v.hp<=0 || disc<0 || along < Math.hypot(x,y)*rules.charge.frontalDot ||
        Math.hypot(v.x-u.x,v.y-u.y)>radius || !terrain.canAttack(u,v,false)) continue;
    const t=Math.max(0,along-Math.sqrt(disc));
    if (t<=travel && (t<at || t===at && v.id<(best?.id??Infinity))) { best=v; at=t; }
  }
  if (best?.id === run.first) { u.followThrough=undefined; return; }
  return best;
}

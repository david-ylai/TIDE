import type { Point, Soldier } from "../domain";
import type { BattleTerrain } from "../terrain";
import type { SquadPosition } from "../squad-tactics";
import { angleDelta } from "../movement-policy";
import type { MountedLine } from "./mounted-line";
import { aiTiming } from "./ai-config";

export interface FrontTrack {
  last: Point;
  origin: Point;
  count: number;
  active?: boolean;
  velocity?: Point;
}

// Use successive live centroids. A casualty can move the centroid without
// anyone marching, so discard the velocity sample when the roster changes.
export function trackFront(track: FrontTrack, center: Point, goal: Point, count: number,
  riders: readonly Soldier[], path: readonly Point[], line: MountedLine | undefined, terrain: BattleTerrain, dt: number,
  front: SquadPosition, enemies: readonly SquadPosition[]) {
  const rider=riders[0];
  const radius=rider.stats.radius, speed=rider.stats.speed;
  const dx=goal.x-track.last.x, dy=goal.y-track.last.y;
  track.last=goal;
  if (count!==track.count || dt<=0 || Math.hypot(dx,dy)>speed*dt*2) {
    track.velocity=undefined;
    track.count=count;
  } else {
    const old=track.velocity;
    track.velocity={x:(old?.x??0)*.5+dx/dt*.5, y:(old?.y??0)*.5+dy/dt*.5};
  }
  // Never shortcut a verified flank through its screen.
  if (path.length!==1) return;
  const x=goal.x-center.x, y=goal.y-center.y, distance=Math.hypot(x,y);
  if (distance<=radius*2 || speed<=0) return;
  const driftX=goal.x-track.origin.x, driftY=goal.y-track.origin.y;
  const lateral=Math.abs(driftX*y-driftY*x)/distance;
  const away=(driftX*x+driftY*y)/distance;
  const course=line?.forward ?? {x:path[0].x-center.x,y:path[0].y-center.y};
  const length=Math.hypot(course.x,course.y);
  if (length<.01) return;
  const fx=course.x/length, fy=course.y/length;
  const across=(u:Point)=>Math.abs((u.x-center.x)*fy-(u.y-center.y)*fx);
  const wing=Math.max(...riders.map(across))+radius;
  if (!track.active && Math.max(lateral,away)<Math.max(radius*2,wing)) return;
  // When another formation has entered the existing charge lane, take
  // the encounter instead of turning the riders through it.
  if (enemies.some(p=>p!==front && p.living.some(u=>{
    const rx=u.x-center.x, ry=u.y-center.y;
    const along=rx*fx+ry*fy;
    if (along<=0) return false;
    if (along<distance && across(u)<wing+u.stats.radius) return terrain.canMove(center,u,radius);
    // A countercharge can reach our existing line before the original
    // target. Check relative travel instead of steering out of its way.
    if (!u.moving || !u.intendedTravel || dt<=0) return false;
    const ax=fx*speed-u.intendedTravel.x/dt, ay=fy*speed-u.intendedTravel.y/dt;
    const relative=ax*ax+ay*ay;
    if (relative<=0) return false;
    const eta=(rx*ax+ry*ay)/relative;
    return eta>0 && eta<distance/speed && eta<aiTiming.counterSeconds &&
      Math.hypot(rx-ax*eta,ry-ay*eta)<wing+u.stats.radius && terrain.canMove(center,u,radius);
  }))) return;

  const lead=Math.min(aiTiming.leadSeconds,Math.max(0,(distance-radius*4)/speed));
  const vx=track.velocity?.x??0, vy=track.velocity?.y??0;
  const t=Math.min(lead,distance*.5/(Math.hypot(vx,vy)||1));
  // Do not spoil a viable charge to chase a formation centre. If the
  // projected enemy footprint still crosses our lanes, keep the run-up.
  if (!track.active && (line || away < radius*2) && front.living.some(u=>{
    const px=u.x+vx*t-center.x, py=u.y+vy*t-center.y;
    return px*fx+py*fy>0 && Math.min(across(u),Math.abs(px*fy-py*fx))<wing+u.stats.radius;
  })) return;
  const predicted={x:goal.x+vx*t,y:goal.y+vy*t};
  const aim=terrain.isFree(predicted,radius) && terrain.canMove(center,predicted,radius) ? predicted : goal;
  if (!terrain.canMove(center,aim,radius)) return;
  const bearing=Math.atan2(course.y,course.x);
  const turn=angleDelta(Math.atan2(aim.y-center.y,aim.x-center.x),bearing);
  const limit=aiTiming.steerRadiansPerSecond*dt;
  const angle=bearing+Math.max(-limit,Math.min(limit,turn));
  const axis={x:Math.cos(angle),y:Math.sin(angle)};
  const point={x:center.x+axis.x*distance,y:center.y+axis.y*distance};
  if (!terrain.canMove(center,point,radius)) return;
  track.active=true;
  return {point,axis};
}

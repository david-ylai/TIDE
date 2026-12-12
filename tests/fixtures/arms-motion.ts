import type { ArmyBattle } from "../../src/idlearmy/battle/army-battle";
import type { Soldier } from "../../src/battle-core/domain";
import { opportunity } from "./idlearmy-front-audit";

export function motion(u: Soldier) {
  return { id:u.id, origin:[u.x,u.y], x:u.x, y:u.y, heading:u.heading, dx:0, dy:0, turn:0,
    windup:0, cooldown:0, moving:0, held:0, idle:0, longest:0, strikeWait:0, reversals:0, turns:0, walls:0 };
}
export function sample(b: ArmyBattle, u: Soldier, t: ReturnType<typeof motion>) {
  const dx=u.x-t.x, dy=u.y-t.y, angle=u.heading-t.heading, turn=Math.atan2(Math.sin(angle), Math.cos(angle));
  if (!b.terrain.canMove(t,u,u.stats.radius)) t.walls++;
  if (dx*t.dx+dy*t.dy < -.16) t.reversals++;
  if (turn*t.turn < -.01) t.turns++;
  Object.assign(t,{x:u.x,y:u.y,heading:u.heading,dx,dy,turn});
  let idle=false;
  if (u.attackAt>=0) t.windup++;
  else if (Math.hypot(dx,dy)>.1) t.moving++;
  else if (u.cooldown>b.time) t.cooldown++;
  else {
    const witness=opportunity(u,b,true);
    if (!witness) t.held++;
    else { idle=true; if(witness.mode==="strike") t.strikeWait++; }
  }
  t.idle=idle?t.idle+1:0;
  t.longest=Math.max(t.longest,t.idle);
}
export function over(rows: ReturnType<typeof motion>[]) {
  return [20,40,60].map(limit=>rows.filter(t=>t.longest>limit).length);
}

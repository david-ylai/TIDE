import type { Soldier } from "../domain";
import type { SquadPosition } from "../squad-tactics";
import type { BattleTerrain } from "../terrain";

// Build from live bodies, not the march anchor. A committed attack remains
// relevant even if the victim has since left the attacker's reach.
export function contactQuery(groups:readonly SquadPosition[], terrain:BattleTerrain){
  const bounds=new Map<SquadPosition,{left:number;right:number;top:number;bottom:number}>();
  const ranges=new Map<Soldier,number>();
  const owners=new Map<number,SquadPosition>();
  for(const p of groups){
    let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
    for(const u of p.living){
      const r=u.stats.radius;
      left=Math.min(left,u.x-r);
      right=Math.max(right,u.x+r);
      top=Math.min(top,u.y-r);
      bottom=Math.max(bottom,u.y+r);
      owners.set(u.id,p);
    }
    bounds.set(p,{left,right,top,bottom});
  }
  return (u:Soldier,p:SquadPosition,committed:boolean,threat=false)=>{
    if(committed && owners.get(u.attackTarget)===p)return true;
    let reach=threat?u.stats.speed*.75+u.stats.range:ranges.get(u);
    if(reach===undefined){
      reach=terrain.attackRange(u);
      ranges.set(u,reach);
    }
    const box=bounds.get(p)!;
    const pad=reach+1e-6;
    if(u.x<box.left-pad || u.x>box.right+pad || u.y<box.top-pad || u.y>box.bottom+pad)return false;
    for(const v of p.living){
      if(Math.hypot(u.x-v.x,u.y-v.y)<=reach+v.stats.radius &&
        (threat?terrain.canMove(u,v,u.stats.radius):terrain.canAttack(u,v,u.kind==="archer")))return true;
    }
    return false;
  };
}

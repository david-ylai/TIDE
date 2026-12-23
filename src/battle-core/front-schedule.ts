import type { SquadPosition } from "./squad-tactics";
import type { Soldier } from "./domain";

// Assign phases once from home geometry. Reflect depth for the opposite
// army so mirrored rows receive the same slots, regardless of global IDs,
// deployment list order or later casualties. Quantize away averaging noise.
export function pairedPhases(positions:readonly SquadPosition[]){
  const phases=new Map<number,number>();
  for(const team of [0,1] as const){
    const rows=positions.filter(p=>p.squad.team===team).map(p=>({
      id:p.squad.id,x:Math.round(p.x*1000),depth:Math.round((team===0?p.y:-p.y)*1000)
    })).sort((a,b)=>a.depth-b.depth || a.x-b.x);
    let phase=-1;
    for(const [i,row] of rows.entries()){
      if(!i || rows[i-1].depth!==row.depth || rows[i-1].x!==row.x)phase++;
      phases.set(row.id,phase);
    }
  }
  return phases;
}

// Only the expensive search for a new formation-wide set of positions is
// staggered. The caller still updates attack eligibility and vacancies each tick.
export type FrontPlan = {
  tick:number;
  closeUp:boolean;
  stage:string;
  members:readonly Soldier[];
  foes:readonly Soldier[];
  ready:Set<number>;
};

export function reuseFront(plan:FrontPlan,phase:number,tick:number,stage:string,closeUp:boolean,
  members:readonly Soldier[],ready:ReadonlySet<number>,foes:readonly Soldier[],stale:boolean,fast=false){
  const period=stage==="breakthrough" ? (fast?4:6) : (fast?3:4);
  if(stale || tick<=plan.tick || tick-plan.tick>=period || (tick+phase)%period===0 ||
    stage!==plan.stage || closeUp!==plan.closeUp || members.length!==plan.members.length)return false;
  // An enemy entering/leaving the outer scan box is not itself a vacancy.
  // A death, loss of contact, or actual change of the line is urgent.
  if(plan.foes.some(u=>u.hp<=0) || !foes.length || !plan.foes.some(u=>foes.includes(u)))return false;
  for(let i=0;i<members.length;i++){
    const u=members[i];
    if(u!==plan.members[i] || plan.ready.has(u.id) && !ready.has(u.id))return false;
  }
  return true;
}

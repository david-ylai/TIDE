import type { Soldier } from "./domain";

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

export function reuseFront(plan:FrontPlan,id:number,tick:number,stage:string,closeUp:boolean,
  members:readonly Soldier[],ready:ReadonlySet<number>,foes:readonly Soldier[],stale:boolean){
  const period=stage==="breakthrough" ? 6 : 4;
  if(stale || tick<=plan.tick || tick-plan.tick>=period || (tick+id)%period===0 ||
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

import type { Impact, Point, Soldier } from "../domain";
import type { SoldierStore } from "../soldier-store";
import type { BattleRules } from "../rules";
import type { BattleTerrain } from "../terrain";
import { behaviorOf, directionalDefense } from "../melee-behavior";

// Rebuild from live commitments every step. A windup that releases this step
// becomes an impact on the next snapshot and is counted only once.
export class AttackBudget {
  private readonly arrows=new Map<number,number>();
  private readonly melee=new Map<number,number>();
  constructor(private readonly rules:BattleRules) {}

  covered(v:Soldier) { return (this.arrows.get(v.id)??0)+1e-8>=v.hp; }
  crowded(v:Soldier) { return (this.melee.get(v.id)??0)>=4; }

  begin(store:SoldierStore,impacts:readonly Impact[],terrain:BattleTerrain,
    protection:(target:Soldier)=>number, launchedOnly=false) {
    this.arrows.clear();
    this.melee.clear();
    for(const shot of impacts) {
      if(launchedOnly && !shot.launched) continue;
      if(shot.kind!=="arrow" || shot.projectilePath || shot.radius || shot.skill) continue;
      const v=store.get(shot.target);
      if(v && v.hp>0 && v.team!==shot.team)
        this.arrow({x:shot.originX,y:shot.originY},v,shot.damage,terrain,protection(v));
    }
    if(launchedOnly) return;
    for(const u of store.units) if(u.hp>0 && u.attackAt>=0 && !u.hero) {
      const v=store.get(u.attackTarget);
      if(v && v.hp>0 && v.team!==u.team &&
        Math.hypot(u.x-v.x,u.y-v.y)<=terrain.attackRange(u)+v.stats.radius)
        this.commit(u,v,terrain,protection(v));
    }
  }

  commit(u:Soldier,v:Soldier,terrain:BattleTerrain,protection:number) {
    if(u.hero) return;
    // A windup can still be interrupted. Reserve 40% until launch.
    if(u.kind==="archer") this.arrow(u,v,u.stats.damage*.40,terrain,protection);
    else this.melee.set(v.id,(this.melee.get(v.id)??0)+1);
  }

  private arrow(origin:Point,v:Soldier,damage:number,terrain:BattleTerrain,protection:number) {
    if(!terrain.canAttack(origin,v,true)) return;
    const amount=damage*(1-v.stats.armor)*(1-(terrain.sample(v.x,v.y).cover??0))*
      (1-protection)*directionalDefense(behaviorOf(this.rules,v),v,origin);
    this.arrows.set(v.id,(this.arrows.get(v.id)??0)+amount);
  }
}

import type { AttackBudget } from "./attack-budget";
import type { Soldier } from "../domain";
import type { BattleRules } from "../rules";
import type { SoldierStore, HealthChange } from "../soldier-store";
import type { BattleTerrain } from "../terrain";
import type { SpatialIndex } from "../spatial-index";
import { forwardOf } from "../contact-space";
import { behaviorOf, legalThrust } from "../melee-behavior";

type Lock = { id:number; next:number; front:Set<number>; blocked:boolean };
const gap=(u:Soldier,v:Soldier)=>Math.hypot(u.x-v.x,u.y-v.y);
const facing=(u:Soldier,v:Soldier)=>
  (Math.sin(u.heading)*(v.x-u.x)-Math.cos(u.heading)*(v.y-u.y))/(gap(u,v)||1);

export function beatsLock(score:number,current:number,urgent:boolean) {
  return score>current*(urgent ? 1 : 1.2);
}

// Only choose opponents in actual weapon reach. Squad routing remains separate.
export class DynamicTargeting {
  private readonly locks=new Map<number,Lock>();
  private readonly hits=new Map<number,{id:number;time:number;pending:boolean;damage:number}>();
  constructor(private readonly rules:BattleRules) {}

  hurt(change:HealthChange) {
    if(change.damage<=0 || change.killed || change.sourceId===null) return;
    // Simultaneous hits must not make the last projectile in the array
    // the retaliation target. Prefer the strongest hit, then a stable tie.
    const prior=this.hits.get(change.unit.id);
    if(this.rules.soldierAI?.attackBatch && prior?.time===change.time &&
      (prior.damage>change.damage || prior.damage===change.damage && prior.id<change.sourceId)) return;
    this.hits.set(change.unit.id,{id:change.sourceId,time:change.time,pending:true,damage:change.damage});
  }

  canRecover(u:Soldier,terrain:BattleTerrain) {
    return this.rules.soldierAI?.pursuitRecovery && u.kind==="cavalry" && u.chargeSpent && !u.chargeArmed &&
      !u.hero && !u.garrison && !!u.regimentId && !terrain.highland && !terrain.passages?.squads.has(u.squad);
  }

  update(u:Soldier,store:SoldierStore,index:SpatialIndex,terrain:BattleTerrain,time:number,tick:number,budget?:AttackBudget,
    retry=false) {
    // Search immediately during a lost windup. Keep the pending attack and
    // public target intact until combat cancels that specific attack ID.
    const preview=u.attackAt>=0 && this.canRecover(u,terrain) && (store.get(u.attackTarget)?.hp ?? 0)<=0;
    if(u.hero || u.garrison || !u.regimentId || (u.attackAt>=0 && !preview) || u.preparingPike ||
      u.followThrough || u.recharge || u.ranged?.mode==="retreating") return;
    const lock=this.locks.get(u.id);
    const hit=this.hits.get(u.id);
    const blocked=u.movementWait==="body" || u.movementWait==="terrain";
    const proposed=store.get(u.target);
    const reach=terrain.attackRange(u);
    const style=behaviorOf(this.rules,u);
    const valid=(v:Soldier|undefined):v is Soldier=>!!v && v.hp>0 && v.team!==u.team &&
      gap(u,v)<=reach+v.stats.radius && (!u.supportForward || forwardOf(u,v,u.supportForward)) &&
      terrain.canAttack(u,v,u.kind==="archer") && legalThrust(style,u,v,index);
    const previous=lock && store.get(lock.id);
    const open=(v:Soldier)=>!budget || u.kind!=="archer" || time<u.cooldown || !budget.covered(v);
    const current=valid(previous) && open(previous) ? previous : valid(proposed) && open(proposed) ? proposed : undefined;
    // Respect released movement orders and ranged firing positions. A melee lock
    // that just became illegal can be replaced at contact without a new order.
    const released=u.kind==="archer" || !previous || previous.id!==u.target;
    if(!preview && !retry && !valid(proposed) && released && !blocked && !hit?.pending) {
      this.locks.delete(u.id);
      return;
    }
    const side=u.team===0?1:0;
    const front=new Set<number>();
    const near=Math.min(reach,u.stats.radius*5);
    for(const v of index.nearby(u.x,u.y,near,side))
      if(gap(u,v)<=near+v.stats.radius && facing(u,v)>.45 && valid(v)) front.add(v.id);
    const entered=!!lock && [...front].some(id=>!lock.front.has(id));
    const variant=this.rules.soldierAI?.bowVariant;
    const support=(this.rules.soldierAI?.bowCover || variant==="assist" || variant==="both" ||
      variant==="assistHold") && u.kind==="archer" && time>=u.cooldown &&
      !terrain.highland && !terrain.definition.obstacles.length;
    const assists=(v:Soldier)=>{
      if (!support || v.kind!=="cavalry" || !(v.chargeArmed || v.followThrough)) return false;
      const victim=store.get(v.attackAt>=0?v.attackTarget:v.target);
      return !!victim && victim!==u && victim.hp>0 && victim.team===u.team &&
        victim.kind==="archer" && victim.squad===u.squad && gap(victim,u)<=3*u.stats.radius &&
        gap(v,victim)<=reach*.5;
    };
    const urgent=!!hit?.pending || entered || (blocked && !lock?.blocked);
    if(current && current===previous && lock && tick<lock.next && !urgent &&
        !(support && index.nearby(u.x,u.y,reach*.5+3*u.stats.radius,side)
          .some(v=>v!==current && assists(v) && valid(v) && open(v)))) {
      lock.front=front;
      lock.blocked=blocked;
      if(!preview && (retry || time>=u.cooldown)) this.bind(u,current,index);
      return;
    }
    const attacker=hit && time-hit.time<=.5 ? hit.id : -1;
    if(hit) hit.pending=false;
    let best:Soldier|undefined, high=-Infinity, held=0;
    for(const v of index.nearby(u.x,u.y,reach,side)) {
      if(!valid(v) || !open(v)) continue;
      const victim=store.get(v.attackAt>=0?v.attackTarget:v.target);
      const backline=victim && victim.hp>0 && victim.team===u.team && victim.kind==="archer";
      const charging=v.kind==="cavalry" && (!!v.chargeArmed || !!v.followThrough);
      // Only immediate formation neighbours support a threatened archer.
      // Legality, pending windups and the arrow budget still take precedence.
      const assist=assists(v);
      const flank=facing(v,u)<.25;
      const distance=gap(u,v)/(reach+v.stats.radius);
      let score=100+30*(1-distance)+(v.id===attacker?30:0)+(victim===u?12:0);
      if(front.has(v.id)) score+=blocked?38:8;
      if(u.kind==="spearman") score+=charging?95:front.has(v.id)?20:0;
      else if(u.kind==="archer") score+=(charging && victim===u?48:assist?36:0)+(v.attackAt>=0?10:0)+
        (v.kind==="archer"?12:0)+Math.min(24,v.stats.damage*(1-v.stats.armor));
      else if(u.kind==="cavalry") score+=(v.kind==="archer"?55:0)+(flank?30:0);
      else if(u.meleeStyle==="shield") score+=backline?75:charging?25:0;
      else score+=(flank?22:0)+10*(1-distance)+(index.targetClaims(v.id)<=1?8:0);
      score-=Math.min(3,Math.max(0,index.targetClaims(v.id)-Number(u.target===v.id)-1))*5;
      if(budget && u.kind!=="archer" && budget.crowded(v) && victim!==u && !charging) score*=.65;
      if(v===current) held=score;
      if(score>high || score===high && v.id<(best?.id??Infinity)) { high=score; best=v; }
    }
    if(!best) { this.locks.delete(u.id); return; }
    const emergency=assists(best) || urgent && (best.id===attacker || (blocked && front.has(best.id)) || best.chargeArmed===true);
    if(current && !beatsLock(high,held,emergency)) best=current;
    this.locks.set(u.id,{id:best.id,next:tick+this.rules.balance.hz/4,front,blocked});
    // A cancelled strike may bind during cooldown. Starting the next strike still requires readiness.
    if(!preview && (retry || time>=u.cooldown)) this.bind(u,best,index);
  }

  private bind(u:Soldier,v:Soldier,index:SpatialIndex) {
    index.changeTarget(u,v.id);
    u.facing=Math.atan2(v.x-u.x,u.y-v.y);
  }
}

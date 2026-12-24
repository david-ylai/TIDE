import { PursuitPlan } from "./pursuit-plan";
import type { SquadPosition } from "../squad-tactics";
import type { RegimentCommand } from "../regiment-formation";
import type { BattleTerrain } from "../terrain";
import type { Point, Soldier } from "../domain";
import { legalThrust, behaviorOf } from "../melee-behavior";
import type { BattleRules } from "../rules";
import type { SpatialIndex } from "../spatial-index";

const gap = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y);
type Pursuit = { squad:number; remaining:number; improved:number };
type Choice = { p:SquadPosition; eta:number; remaining:number; engaged:boolean; stalled:boolean };

// Keep assignment state on the battle's planner. Reuse ordinary formation
// commands, including their route, collision and specialist controllers.
export class Relief {
  private readonly plan=new PursuitPlan();
  private lastChase?: { target:number; best:number; improved:number };
  private readonly reassigned = new Map<number,{target:number; until:number}>();
  private readonly pursuits = new Map<number,Pursuit>();
  constructor(private readonly rules: BattleRules) {}

  update(positions:readonly SquadPosition[], commands:ReadonlyMap<string,RegimentCommand>,
    terrain:BattleTerrain, time:number, index:SpatialIndex) {
    const integrated=this.rules.soldierAI?.integrated;
    for (const side of [0,1]) {
      const friends=positions.filter(p=>p.squad.team===side && !p.squad.holdArea && p.squad.regimentId);
      const enemies=positions.filter(p=>p.squad.team!==side);
      const coordinated=this.rules.soldierAI?.coordinatedPursuit && !terrain.highland && enemies.length>1;
      const small=enemies.filter(e=>e.living.length<=(coordinated?3:2));
      if (!small.length || !friends.length) continue;
      const cmd=(p:SquadPosition)=>commands.get(p.squad.regimentId!)!;
      const busy=new Set<number>();
      const protectedTargets=new Set<number>();
      const load=new Map<number,number>();
      const tick=Math.round(time*this.rules.balance.hz);
      const contact=(u:Soldier,v:Soldier)=>(u.control?.untilTick??0)<=tick &&
        gap(u,v)<=terrain.attackRange(u)+v.stats.radius &&
        terrain.canAttack(u,v,u.kind==="archer") && legalThrust(behaviorOf(this.rules,u),u,v,index);
      const route=(p:SquadPosition,e:SquadPosition)=>{
        const r=Math.max(...p.living.map(u=>u.stats.radius));
        // SquadPosition is a slot-adjusted anchor. Route to the living front,
        // not the former centre of a depleted formation.
        const dest=terrain.slot({x:(e.left+e.right)/2,y:(e.top+e.bottom)/2},r);
        if (terrain.canMove(p,dest,r)) return gap(p,dest);
        const path=terrain.navigation.route("relief:"+p.squad.id+":"+e.squad.id,p,dest,r,undefined,e.squad.id,true);
        return path.length ? path.reduce((n,q,i)=>n+gap(i?path[i-1]:p,q),0) : Infinity;
      };
      const speed=(p:SquadPosition)=>Math.max(1,Math.min(...p.living.map(u=>u.stats.speed)));
      const hp=(p:SquadPosition)=>p.living.reduce((n,u)=>n+u.hp,0);
      if(coordinated){
        this.plan.update(friends,enemies,cmd,route,speed,contact,p=>{
          const c=cmd(p);
          return !c.bracing && !terrain.passages?.squads.has(p.squad.id) &&
            !c.mountedContact?.retainMarch && !c.flankManeuver?.mountedApproach &&
            !p.living.some(u=>u.coast || u.followThrough || u.garrison || u.hero) &&
            p.living.some(u=>(u.control?.untilTick??0)<=tick && u.stats.speed>0 && (u.castUntil??0)<=time);
        },time,this.rules.balance.stuckSeconds,this.rules.balance.stuckProgress,this.rules.balance.localEngage);
        continue;
      }
      const enemyTeam=side===0?1:0;
      for (const p of friends) {
        const c=cmd(p);
        if (c.targetSquad!==undefined) load.set(c.targetSquad,(load.get(c.targetSquad)??0)+1);
        if (c.bracing || terrain.passages?.squads.has(p.squad.id) ||
            this.rules.soldierAI?.armyAllocation && (c.flankManeuver?.mountedApproach ||
              c.mountedContact?.retainMarch || p.living.some(u=>u.coast)) ||
            p.living.some(u=>u.attackAt>=0 || u.followThrough ||
              index.nearby(u.x,u.y,terrain.attackRange(u),enemyTeam).some(v=>v.hp>0 && contact(u,v))))
          busy.add(p.squad.id);
      }
      for (const e of small) {
        const id=e.squad.id, old=this.pursuits.get(id);
        const options:Choice[]=[];
        for(const p of friends) {
          const engaged=p.living.some(u=>e.living.some(v=>contact(u,v)));
          if (!engaged && (busy.has(p.squad.id) || p.living.every(u=>
              (u.control?.untilTick??0)>tick || u.stats.speed<=0))) continue;
          const remaining=engaged?0:route(p,e);
          if(!Number.isFinite(remaining)) continue;
          const stalled=!engaged && old?.squad===p.squad.id && remaining>=old.remaining-this.rules.balance.stuckProgress &&
            time-old.improved>=this.rules.balance.stuckSeconds;
          options.push({p,remaining,engaged,stalled,eta:remaining/speed(p)});
        }
        options.sort((a,b)=>Number(b.engaged)-Number(a.engaged)||Number(a.stalled)-Number(b.stalled)||
          a.eta-b.eta||a.p.squad.id-b.p.squad.id);
        // Retain a reachable assignment before diverting an unrelated front.
        const assigned=this.rules.soldierAI?.distribution && enemies.length>1 && !options[0]?.engaged
          ? options.find(o=>!o.stalled && cmd(o.p).targetSquad===id) : undefined;
        const prior=options.find(o=>o.p.squad.id===old?.squad);
        const best=prior && !prior.stalled && !options[0]?.engaged ? prior : assigned ?? options[0];
        if(!best) continue;
        const owner=best.p.squad.id;
        // Explicit handover when the previous pursuer has died or lost its route.
        if (!best.engaged && enemies.length>1 && cmd(best.p).targetSquad!==id) {
          if (!old || (prior && !prior.stalled)) continue;
          cmd(best.p).reliefTarget=id;
        }
        if(!old || old.squad!==owner || best.remaining<old.remaining-this.rules.balance.stuckProgress)
          this.pursuits.set(id,{squad:owner,remaining:best.remaining,improved:time});
        if(this.rules.soldierAI?.armyAllocation && (!best.engaged || cmd(best.p).targetSquad===id))
          cmd(best.p).chaseOwner=id;
        busy.add(owner);
        let covered=e.living.every(v=>friends.some(f=>f.living.some(u=>contact(u,v))));
        // Reserve one reachable pursuer per uncovered survivor before
        // releasing other formations. Do not interrupt ongoing attacks.
        if(integrated && !covered && enemies.length>1) {
          const compact=this.rules.soldierAI?.distribution && best.p.living.length>=e.living.length &&
            Math.hypot(e.right-e.left,e.bottom-e.top)<=this.rules.balance.localEngage;
          const needed=compact ? 0 : e.living.length-1; // The selected owner already covers one.
          const backup=options.filter(o=>!o.engaged && !o.stalled && !busy.has(o.p.squad.id) &&
            cmd(o.p).targetSquad===id).slice(0,needed);
          if(backup.length===needed && !best.stalled) {
            for(const o of backup){
              busy.add(o.p.squad.id);
              if(this.rules.soldierAI?.armyAllocation)cmd(o.p).chaseOwner=id;
            }
            covered=true;
          }
        }
        if(covered || enemies.length===1) protectedTargets.add(id);
        if(enemies.length===1 && e.living.length===1) {
          // Only the final open-field chase can park spare ranks. Never restrict
          // a committed charge, a passage, or another formation's active fight.
          const foe=e.living[0], group=best.p, c=cmd(group);
          if(this.rules.soldierAI?.distribution && !terrain.highland && !best.stalled &&
            !terrain.passages?.squads.has(group.squad.id) && group.squad.kind!=="archer" &&
            !group.living.some(u=>u.kind==="cavalry" && !u.chargeSpent || u.followThrough || u.recharge)) {
            const available=group.living.filter(u=>u.stats.speed>0 && (u.control?.untilTick??0)<=tick &&
              (u.castUntil??0)<=time && terrain.canMove(u,foe,u.stats.radius))
              .sort((a,b)=>gap(a,foe)-gap(b,foe)||a.id-b.id);
            if(available.length>=4) {
              const distance=gap(available[0],foe);
              if(this.lastChase?.target!==foe.id || distance<this.lastChase.best-this.rules.balance.stuckProgress)
                this.lastChase={target:foe.id,best:distance,improved:time};
              if(time-this.lastChase.improved<this.rules.balance.stuckSeconds || best.engaged) {
                const lead=new Set(available.slice(0,4).map(u=>u.id));
                for(const u of group.living) if(!lead.has(u.id) && u.attackAt<0 && !contact(u,foe))
                  (c.chaseReserve??=new Set()).add(u.id);
              }
            }
          }
          for(const p of friends) if(!busy.has(p.squad.id)){
            const c=cmd(p);
            c.standby=true;
          }
        }
      }
      if(enemies.length===1 || !protectedTargets.size) continue;
      for(const p of friends) {
        const c=cmd(p), old=c.targetSquad;
        const reserved=this.reassigned.get(p.squad.id);
        const destination=reserved && enemies.find(e=>e.squad.id===reserved.target);
        if (reserved && destination && reserved.until>time && !protectedTargets.has(reserved.target) &&
            !busy.has(p.squad.id) && c.targetSquad===reserved.target && Number.isFinite(route(p,destination))) {
          c.reliefTarget=reserved.target;
        } else this.reassigned.delete(p.squad.id);
        if(old===undefined || !protectedTargets.has(old) || busy.has(p.squad.id) ||
            c.flankManeuver?.mountedApproach || (!integrated && p.squad.kind==="archer")) continue;
        const options=enemies.filter(e=>!protectedTargets.has(e.squad.id)).map(e=>{
          const count=load.get(e.squad.id)??0;
          const allies=friends.filter(a=>a!==p && cmd(a).targetSquad===e.squad.id && gap(a,e)<this.rules.balance.localEngage);
          const pressure=allies.length?hp(e)/Math.max(1,allies.reduce((n,a)=>n+hp(a),0)):0;
          const travel=route(p,e)/speed(p);
          const openings=allies.length ? e.living.filter(v=>!allies.some(a=>a.living.some(u=>contact(u,v)))).length :
            e.living.length;
          const room=Math.max(1,openings)/Math.max(1,p.living.length);
          return {e,cost:travel*(1+count/room)/(1+Math.min(2,pressure))};
        }).filter(x=>Number.isFinite(x.cost)).sort((a,b)=>a.cost-b.cost||a.e.squad.id-b.e.squad.id);
        if(!options.length) continue;
        const id=options[0].e.squad.id;
        // Resolve ordinary command geometry in this planning pass.
        this.reassigned.set(p.squad.id,{target:id,until:time+this.rules.balance.stuckSeconds});
        c.reliefTarget=id;
        load.set(id,(load.get(id)??0)+1);
      }
    }
  }
}

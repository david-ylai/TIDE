import type { Point, Soldier } from "../../battle-core/domain";
import type { SquadPosition } from "../../battle-core/squad-tactics";
import type { BattleTerrain } from "../../battle-core/terrain";
import type { RegimentCommand } from "../../battle-core/regiment-formation";
import type { DecisionSchedule } from "../../battle-core/decision-schedule";
import type { FormationAction, FormationCandidate, FormationDecision, FormationStrategy } from "../../battle-core/formation-strategy";
import type { TacticalParameters } from "../data/tactical-parameters";

type Group = { id: string; positions: SquadPosition[]; units: Soldier[]; center: Point; role: string };
type Memory = { decision: FormationDecision; origin: Point; forward: Point; progress: Point; progressAt: number; revision: number };
const distance = (a: Point,b: Point) => Math.hypot(a.x-b.x,a.y-b.y);
const mean = (units: readonly Soldier[]) => units.reduce((p,u)=>({x:p.x+u.x/units.length,y:p.y+u.y/units.length}),{x:0,y:0});
const freezes = (d: FormationDecision): FormationDecision => Object.freeze({...d,
  candidates:Object.freeze(d.candidates.map(c=>Object.freeze({...c,reasons:Object.freeze([...c.reasons])})))});

/** Army reservations choose sectors; existing regiment march/flanks and soldiers execute.
 * Decisions run per formation window, never a global search for every soldier. */
export class ArmyTactics implements FormationStrategy {
  private readonly memory = new Map<string,Memory>();
  private nextAt = 0;
  constructor(private readonly parameters: TacticalParameters) {}
  target(id:string) { return this.memory.get(id)?.decision.target; }
  controlsTarget(id:string) { return !["cavalry","archer"].includes(this.memory.get(id)?.decision.role??""); }
  describe(id:string) { return this.memory.get(id)?.decision; }

  reconcile(commands:ReadonlyMap<string,RegimentCommand>,time:number):void {
    for(const [id,command] of commands) {
      const m=this.memory.get(id);
      const specialized=m&&["cavalry","archer"].includes(m.decision.role);
      if(!m||command.targetSquad===m.decision.target&&!specialized)continue;
      // Existing ranged and mounted controllers validate firing positions and
      // whole-regiment corridors; do not write a competing target next tick.
      m.decision=freezes({...m.decision,target:command.targetSquad,
        action:command.flankManeuver?.mountedApproach?"maneuver":m.decision.action,
        changedAt:command.targetSquad===m.decision.target?m.decision.changedAt:time,
        reason:m.decision.role==="cavalry"?"delegated-whole-regiment-corridor":
          m.decision.role==="archer"?"delegated-legal-firing-position":"role-route-adopted"});
    }
  }

  update(positions:readonly SquadPosition[], commands:ReadonlyMap<string,RegimentCommand>,
    terrain:BattleTerrain,time:number,schedule?:DecisionSchedule):void {
    const live=new Set(positions.map(p=>p.squad.id));
    const invalid=[...this.memory.values()].some(m=>m.revision!==terrain.navigation.revision||
      m.decision.target!==undefined&&!live.has(m.decision.target));
    if(!invalid&&time<this.nextAt)return;
    if(!invalid&&schedule&&!schedule.due("formationTactics"))return;
    const groups=new Map<string,Group>();
    for(const p of positions) {
      const id=p.squad.regimentId;if(!id)continue;
      let g=groups.get(id);
      if(!g){g={id,positions:[],units:[],center:p,role:p.living[0].archetypeId??p.squad.meleeStyle??p.squad.kind};groups.set(id,g)}
      g.positions.push(p);g.units.push(...p.living);
    }
    for(const g of groups.values())g.center=mean(g.units);
    this.nextAt=time+this.parameters.interval;
    schedule?.record("formationTactics");
    const claims=new Map<number,number>();
    const ordered=[...groups.values()].sort((a,b)=>{
      const active=(g:Group)=>g.units.some(u=>u.attackAt>0)?0:1;
      return active(a)-active(b)||a.positions[0].squad.id-b.positions[0].squad.id;
    });
    // Preserve occupied fronts before allocating unengaged formations.
    for(const g of ordered) {
      const previous=this.memory.get(g.id)?.decision.target;
      if(previous!==undefined&&g.units.some(u=>u.attackAt>0))claims.set(previous,(claims.get(previous)??0)+1);
    }
    for(const g of ordered) {
      const friends=[...groups.values()].filter(f=>f.units[0].team===g.units[0].team&&f!==g);
      const enemies=positions.filter(p=>p.squad.team!==g.units[0].team);
      const old=this.memory.get(g.id),p=this.parameters;
      const enemyCenter=enemies.length?mean(enemies.flatMap(e=>e.living)):g.center;
      const length=distance(g.center,enemyCenter)||1;
      const mountedNeighbour=p.mountedNeighbourBearing&&friends.some(f=>f.role==="cavalry"&&
        distance(f.center,g.center)<=(commands.get(f.id)?.contactRadius??0)+(commands.get(g.id)?.contactRadius??0));
      // Capture only at deployment: later passing riders must not rotate an
      // established front. Reuse existing contact extents, not a map-specific radius.
      const forward=old?.forward??(p.deploymentBearing||mountedNeighbour
        ? {x:Math.sin(g.units[0].heading),y:-Math.cos(g.units[0].heading)}
        : {x:(enemyCenter.x-g.center.x)/length,y:(enemyCenter.y-g.center.y)/length});
      const origin=old?.origin??{...g.center};
      const engaged=(enemy:SquadPosition)=>g.units.some(u=>enemy.living.some(v=>
        (u.attackAt>0&&u.attackTarget===v.id)||distance(u,v)<=terrain.attackRange(u)+v.stats.radius&&terrain.canAttack(u,v,u.kind==="archer")));
      const fixed=enemies.find(e=>e.squad.id===old?.decision.target&&engaged(e));
      const active=fixed??enemies.find(engaged);
      const command=commands.get(g.id);
      const committedRoute=command?.flankManeuver?.mountedApproach&&g.units.some(u=>!u.chargeSpent)
        ?enemies.find(e=>e.squad.id===command.targetSquad):undefined;
      const candidates:FormationCandidate[]=enemies.map(enemy=>{
        const target=mean(enemy.living),r=Math.max(...g.units.map(u=>u.stats.radius));
        const d=distance(g.center,target)||1,reach=Math.min(...g.units.map(u=>terrain.attackRange(u)));
        const end=terrain.slot({x:target.x-(target.x-g.center.x)/d*(reach*.8+r),
          y:target.y-(target.y-g.center.y)/d*(reach*.8+r)},r);
        const direct=terrain.canMove(g.center,end,r);
        const route=active===enemy?[]:direct?[end]:terrain.navigation.route(
          `utility:${g.id}:${enemy.squad.id}`,g.center,end,r,undefined,enemy.squad.id,true);
        let routeLength=0,from=g.center;
        for(const point of route){routeLength+=distance(from,point);from=point}
        const reachable=active===enemy||route.length>0;
        const dx=target.x-origin.x,dy=target.y-origin.y;
        const lateral=Math.abs(dx*-forward.y+dy*forward.x),backward=Math.max(0,-dx*forward.x-dy*forward.y);
        const helping=friends.filter(f=>commands.get(f.id)?.targetSquad===enemy.squad.id);
        const shield=friends.some(f=>f.role==="shield"&&distance(f.center,target)<distance(g.center,target)&&
          distance(f.center,g.center)<reach*3);
        const roleAction:FormationAction=g.role==="shield"?"defend":g.role==="spearman"?"support":
          g.role==="archer"?"shoot":g.role==="cavalry"?"maneuver":"advance";
        // Cavalry archer preference is owned by CavalryApproach, which verifies
        // the complete body corridor. A point-route bonus would bypass it.
        const roleFit=g.role==="spearman"&&shield;
        const count=claims.get(enemy.squad.id)??0;
        const ownClaim=fixed===enemy&&g.units.some(u=>u.attackAt>0)?1:0;
        const reserved=Math.max(0,count-ownClaim);
        const hp=helping.reduce((n,f)=>n+f.units.reduce((s,u)=>s+u.hp,0),0);
        const pressure=helping.length?Math.min(1,enemy.living.reduce((n,u)=>n+u.hp,0)/Math.max(1,hp)):0;
        // Role eligibility and legal routes precede the provisional utility cost.
        return {target:enemy.squad.id,action:active===enemy?"engage":roleAction,eligible:reachable,
          routeLength,claims:reserved,score:-(routeLength+lateral*p.lateralCost+backward*p.backwardCost+
            reserved*p.crowdingCost-pressure*p.supportBenefit-(roleFit?p.roleBenefit:0)),
          reasons:[reachable?"legal-route":"no-legal-route",`deployment-lateral:${lateral.toFixed(2)}`,
            `occupied:${reserved}`,...(roleFit?["role-support-opportunity"]:[]),...(helping.length?["adjacent-front-needs"]:[])]};
      });
      candidates.sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||a.target-b.target);
      const previous=candidates.find(c=>c.target===old?.decision.target&&c.eligible);
      let selected=candidates.find(c=>c.eligible),reason="role-and-army-utility";
      const progress=!old||distance(old.progress,g.center)>=p.progressDistance;
      const stalled=!!old&&!progress&&time-old.progressAt>=p.stalledSeconds;
      if(active){selected=candidates.find(c=>c.target===active.squad.id);reason="retain-legal-combat"}
      else if(committedRoute){selected=candidates.find(c=>c.target===committedRoute.squad.id);reason="retain-verified-role-route"}
      else if(previous&&old?.revision===terrain.navigation.revision&&!stalled&&
        (time-old.decision.changedAt<p.commitment||!selected||selected.score<previous.score+p.switchMargin)) {
        selected=previous;reason="commitment-and-hysteresis";
      }else if(old?.revision!==undefined&&old.revision!==terrain.navigation.revision)reason="terrain-revision";
      else if(old?.decision.target!==undefined&&!live.has(old.decision.target))reason="target-invalid";
      else if(stalled)reason="progress-reassessment";
      if(g.positions[0].squad.holdArea){selected=undefined;reason="scenario-hold-order"}
      if(selected)claims.set(selected.target,(claims.get(selected.target)??0)+(fixed?.squad.id===selected.target&&g.units.some(u=>u.attackAt>0)?0:1));
      const action=selected?.action??"reserve",changed=selected?.target!==old?.decision.target||action!==old?.decision.action;
      this.memory.set(g.id,{origin,forward,progress:progress?{...g.center}:old!.progress,
        progressAt:progress?time:old!.progressAt,revision:terrain.navigation.revision,
        decision:freezes({time,role:g.role,authority:["archer","cavalry"].includes(g.role)?"role-controller":"utility",
          action,target:selected?.target,reason:!selected&&reason!=="scenario-hold-order"?"no-reachable-sector":reason,
          changedAt:changed||!old?time:old.decision.changedAt,candidates})});
    }
    for(const id of this.memory.keys())if(!groups.has(id))this.memory.delete(id);
  }
}

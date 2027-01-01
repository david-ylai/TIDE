import type {
  BattleEvent,
  HeroKind,
  Impact,
  Point,
  Soldier,
  SkillStatus,
} from "./domain";
import type { SoldierStore } from "./soldier-store";
import type { SpatialIndex } from "./spatial-index";
import type { BattleTerrain } from "./terrain";
import type { DamageObserver } from "./observation";
import { noCombatEffects, type CombatEffectSource } from "./combat-effects";
import type { createEvents } from "./events";
import type { createTiming } from "./timing";
import type { createMotion } from "./motion";
import type { createRunGuards } from "./run-guards";
import type { RunGuards as BattleGuards } from "./run-guards";
import type { createRunProjectiles } from "./run-projectiles";
import type { createRunTactics } from "./run-tactics";
import { beginFollow, nextContact, DynamicTargeting, AttackBudget } from "./soldier-ai/soldier-ai";
import { frontalShield, shieldWall, transferPush, type Wall } from "./soldier-ai/shield-wall";
import { assignPikes } from "./soldier-ai/pike-interception";
import { ChargeMomentum, stunTicks } from "./soldier-ai/charge-momentum";
import { firstBody, combinedPush, type ContactStrike } from "./soldier-ai/charge-contact";
import { balancedTurns, ChargePriority } from "./soldier-ai/charge-priority";
import { afterImpact } from "./soldier-ai/charge-waves";
import type { createCharge } from "./charge";
import type { BattleRules } from "./rules";
import type { HeroCombatPolicy } from "./hero-policy";
import { AttackFacts } from "./attack-facts";
import { forwardOf } from "./contact-space";
import { behaviorOf, directionalDefense, legalThrust, classifyHitDirection } from "./melee-behavior";

export function createCombat(
  rules: BattleRules,
  events: ReturnType<typeof createEvents>,
  timing: ReturnType<typeof createTiming>,
  motion: ReturnType<typeof createMotion>,
  runGuards: ReturnType<typeof createRunGuards>,
  runProjectiles: ReturnType<typeof createRunProjectiles>,
  runTactics: ReturnType<typeof createRunTactics>,
  charge: ReturnType<typeof createCharge>,
  heroPolicy?: HeroCombatPolicy,
) {
  const { balance: B, charge: R, modifiers: rewardRules } = rules;
  const strictEngagement = rules.engagement === "v1";
  const { BattleEvents, observeDamageFacts } = events;
  const { createBattleSessionId, dueTick, tickAtTime } = timing;
  const { displaceFrom, resetChargeDistance } = motion;
  const { RunGuards } = runGuards;
  const { piercingPath, stepPiercing } = runProjectiles;
  const { braceExtension, chargeOptions, reformRider, skillDamageMultiplier } = runTactics;
  const { canCharge, closeForCharge, chargeTargets, finishRaidImpact, isBracedAgainst, isControlled, stagger } = charge;

  class CombatSystem {
    private readonly priority=rules.soldierAI?.pairedCharge ? new ChargePriority() : undefined;
    private readonly targeting = rules.soldierAI?.dynamicTargeting ? new DynamicTargeting(rules) : undefined;
    private readonly budget = rules.soldierAI?.distribution ? new AttackBudget(rules) : undefined;
    frontThreats(time:number) {
      if (!rules.soldierAI?.frontRank || !this.budget) return;
      this.budget.begin(this.store,this.impacts,this.terrain,v=>this.guards.reduction(v,time),true);
      return new Set(this.store.units.filter(u=>u.hp>0 && this.budget!.covered(u)).map(u=>u.id));
    }
    observeAttackStart?: (
      source: Readonly<Soldier>,
      target: Readonly<Soldier>,
      distance: number,
      reach: number,
    ) => void;
    readonly impacts: Impact[] = [];
    get events(): readonly BattleEvent[] {
      return this.journal.presentation;
    }
    private momentum=rules.soldierAI?.momentumImpact?new ChargeMomentum(rules):undefined;
    observeChargeMomentum() {
      return this.momentum ??= new ChargeMomentum(rules);
    }
    private nextImpact = 0;
    skillReadyAt = 0;
    readonly guards: BattleGuards;
    private readonly retaliationReady = new Map<number, number>();
    private readonly shots = new Map<number, number>();
    private readonly attackFacts?: AttackFacts;
    constructor(
      private readonly store: SoldierStore,
      private readonly index: SpatialIndex,
      private readonly terrain: BattleTerrain,
      private readonly heroKind: HeroKind | undefined,
      observeDamage?: DamageObserver,
      readonly journal = new BattleEvents(createBattleSessionId()),
      readonly runEffects: CombatEffectSource = noCombatEffects,
      detailedAttackFacts = false,
    ) {
      if (detailedAttackFacts) this.attackFacts = new AttackFacts(journal);
      this.guards = new RunGuards(runEffects, store, index);
      journal.subscribeCore((event) => {
        if (
          event.type === "knockback" &&
          event.amount > 0 &&
          event.targetId !== null
        )
          this.guards.resetHold(event.targetId);
      });
      store.observeHealth((change) => {
        this.targeting?.hurt(change);
        this.journal.recordHealth(change, store, heroKind);
        if(change.killed && rules.soldierAI?.momentumControl && change.unit.kind==="cavalry"){
          change.unit.followThrough=change.unit.coast=undefined;
          resetChargeDistance(change.unit);
        }
        if (change.killed) this.attackFacts?.interrupt(change.unit, change.time);
      });
      if (observeDamage)
        this.journal.subscribe(observeDamageFacts(observeDamage));
    }
    private damage(
      source: Soldier,
      target: Soldier,
      damage: number,
      time: number,
      charge = false,
      knockbackAmount?: number,
      attackOrigin: Point = source,
      attackId?: number,
      impactId?: number,
      deferred?: (()=>void)[]|"batch",
    ): number {
      if (
        target.hp <= 0 ||
        (strictEngagement && target.team === source.team) ||
        !this.terrain.canAttack(attackOrigin, target, source.kind === "archer")
      ) {
        if (attackId !== undefined)
          this.attackFacts?.cancel(source.id, target.id, target, time, attackId, impactId);
        return 0;
      }
      const style = behaviorOf(rules,target);
      const factor = directionalDefense(style,target,attackOrigin);
      const beforeShield =
        damage *
        (1 - target.stats.armor) *
        (1 - (this.terrain.sample(target.x, target.y).cover ?? 0)) *
        (1 - this.guards.reduction(target, time));
      const dealt = beforeShield * factor;
      const defense = rules.directionalDefenseFacts && style?.frontDefense ? Object.freeze({
        ...classifyHitDirection(target,attackOrigin,style.frontDefense.dot),
        factor,origin:Object.freeze({x:attackOrigin.x,y:attackOrigin.y}),
      }) : undefined;
      const previousHp = target.hp;
      this.store.hurt(target, dealt, time, { sourceId: source.id, charge, ...(defense ? {defense} : {}) });
      const actual = previousHp - target.hp;
      this.attackFacts?.hit(source, target, time, actual, attackId, impactId);
      if (defense && beforeShield > dealt)
        this.journal.publish({type:"shieldBlocked",amount:0,attackId:attackId??null,impactId:impactId??null,
          factor,prevented:beforeShield-dealt,sector:defense.sector,heading:target.heading,origin:defense.origin},time,source.id,target.id,target);
      if(deferred==="batch")return actual;
      if(deferred){
        const origin={...source};
        deferred.push(()=>this.react(source,target,origin,actual,time,charge,knockbackAmount));
      }else this.react(source,target,source,actual,time,charge,knockbackAmount);
      return actual;
    }

    private react(source:Soldier,target:Soldier,origin:Soldier,actual:number,time:number,charge:boolean,knockbackAmount?:number){
      const knockback =
        knockbackAmount ?? (charge ? B.chargeKnockback : B.meleeKnockback);
      const distance = strictEngagement && target.hp <= 0 ? 0 : displaceFrom(
        origin,
        target,
        knockback,
        this.terrain,
        this.index,
      );
      this.journal.publish(
        { type: "knockback", amount: distance },
        time,
        source.id,
        target.id,
        target,
      );
      this.journal.present(
        charge ? "charge" : target.stats.armor >= 0.3 ? "block" : "hit",
        actual,
        time,
        source.id,
        target.id,
        target,
      );

    }
    private schedule(
      impact: Omit<Impact, "sessionId" | "createdTick" | "dueTick">,
    ): void {
      const complete = {
        ...impact,
        sessionId: this.journal.sessionId,
        createdTick: tickAtTime(impact.created),
        dueTick: dueTick(impact.at, impact.created),
      };
      this.impacts.push(complete);
      this.journal.publish(
        {
          type: "impactScheduled",
          amount: 0,
          impactId: impact.id,
          dueTick: complete.dueTick,
          ...(impact.attackId === undefined ? {} : { attackId: impact.attackId }),
        },
        impact.created,
        impact.source,
        impact.target,
        impact,
      );
    }
    private hitStun(v:Soldier,base:number){
      if(!rules.soldierAI?.momentumControl || v.kind!=="cavalry")return base;
      return stunTicks(this.momentum?.state(v.id)?.residual??0);
    }

    private stoppingPike(u:Soldier,time:number){
      return this.index
        .nearby(
          u.x,
          u.y,
          B.pikeStopDistance +
            (u.team === 1 && this.runEffects.get("braceRule", "steady")
              ? rewardRules.frontalBraceExtensionCap
              : 0),
          u.team === 0 ? 1 : 0,
        )
        .find(
          (v) =>
            Math.hypot(v.x - u.x, v.y - u.y) <=
              B.pikeStopDistance + braceExtension(v, this.runEffects) &&
            this.terrain.canAttack(v, u, false) &&
            isBracedAgainst(v, u, time, braceExtension(v, this.runEffects)),
        );
    }

    private blockCharge(u:Soldier,pike:Soldier,time:number){
      if(rules.soldierAI?.pikeInterception)
        pike.brace={heading:pike.heading,readyAt:time+R.pikePrepareSeconds};
      this.momentum?.record(u,pike,"brace");
      u.followThrough = undefined;
      this.damage(
        pike,
        u,
        pike.stats.damage * B.pikeCounterMultiplier,
        time,
      );
      const retaliation = this.runEffects.get("braceRule", "retaliate");
      if (
        retaliation &&
        pike.team === 0 &&
        !pike.hero &&
        u.hp > 0 &&
        time >= (this.retaliationReady.get(pike.id) ?? 0)
      ) {
        this.retaliationReady.set(pike.id, time + retaliation.cooldown);
        this.damage(pike, u, pike.stats.damage * retaliation.amount, time);
      }
      resetChargeDistance(u);
      if (rules.cavalryTrial) u.chargeSpent = true;
      u.chargeReadyAt = rules.soldierAI?.chargeWaves ? 0 : time + B.chargeCooldown;
      u.attackAt = -1;
      this.attackFacts?.interrupt(u, time);
      stagger(pike, u, R.pikeStopSeconds, time, this.journal);
      finishRaidImpact(u, time);
      this.journal.publish(
        { type: "chargeBlocked", amount: 1, team: u.team },
        time,
        pike.id,
        u.id,
        u,
      );
      this.journal.present(
        "brace",
        B.pikeStopDistance,
        time,
        pike.id,
        u.id,
        pike,
      );
    }

    private validImpact(u:Soldier,v:Soldier){
        const d=Math.hypot(u.x-v.x,u.y-v.y);
        if(d>u.stats.range+B.meleeImpactTolerance+v.stats.radius)return false;
        const style=behaviorOf(rules,u);
        if((style?.weapon==="reach" || style?.attackDot!==undefined) &&
          (d>this.terrain.attackRange(u)+v.stats.radius || !legalThrust(style,u,v,this.index)))return false;
        if(u.attackSupportForward && (!forwardOf(u,v,u.attackSupportForward) ||
          d>this.terrain.attackRange(u)+v.stats.radius))return false;
        return chargeTargets(u,v,this.index,this.terrain,chargeOptions(u,this.runEffects)).length>0;
    }

    private resolveContacts(time:number,tick:number){
      const hit=rules.soldierAI!.impact!,momentum=this.momentum!;
      const resolved=new Set<Soldier>(),strikes:ContactStrike[]=[];
      const blocks:{u:Soldier;pike:Soldier}[]=[];
      const groups=new Map<Soldier,ContactStrike[]>();
      // Reserve before damage, including riders still approaching or winding up.
      const assigned=rules.soldierAI?.pikeInterception?assignPikes(this.store.units,this.index,
        B.pikeStopDistance+rewardRules.frontalBraceExtensionCap,
        u=>!u.coastingStep && !u.recharge && (u.castUntil??0)<=time && !isControlled(u,time) &&
          (u.followThrough?u.moving && momentum.canFollow(u.id,u.followThrough.first) &&
            this.terrain.sample(u.x,u.y).charge:canCharge(u,time,this.terrain)),
        (p,u)=>isBracedAgainst(p,u,time,braceExtension(p,this.runEffects)) && this.terrain.canAttack(p,u,false))
        :undefined;
      if(assigned)for(const [u,pike] of assigned){
        blocks.push({u,pike});resolved.add(u);
      }
      for(const u of this.store.units){
        if(resolved.has(u) || u.kind!=="cavalry" || u.hp<=0 || u.coastingStep || u.recharge ||
          (u.castUntil??0)>time || isControlled(u,time))continue;
        const run=u.followThrough;
        if(run ? !u.moving || !momentum.canFollow(u.id,run.first) || !this.terrain.sample(u.x,u.y).charge :
          u.attackAt<0 || u.attackAt>time || !canCharge(u,time,this.terrain))continue;
        const pike=assigned?undefined:this.stoppingPike(u,time);
        if(pike){blocks.push({u,pike});resolved.add(u);continue;}
        const valid=(v:Soldier)=>this.validImpact(u,v);
        let v=run?nextContact(u,this.index,this.terrain,rules):
          firstBody(u,this.index,rules.cavalryTrial!.contactMargin,B.collisionBroadphaseRadius,valid);
        if(!v && !run){
          const lock=this.store.get(u.attackTarget);
          if(lock && valid(lock))v=lock;
        }
        if(!v){
          if(run){
            if(tick>=run.until || run.remaining<=0)u.followThrough=undefined;
            resolved.add(u);
          }
          continue;
        }
        strikes.push({u,v,heading:run?.heading??u.heading,startX:u.x,startY:u.y,run});
        resolved.add(u);
      }
      // No health, displacement or control changes until all contacts are reserved.
      strikes.sort((a,b)=>a.u.id-b.u.id);
      for(const s of strikes){
        const {u,v,run}=s;
        s.attackId=run?run.attackId:this.attackFacts?.take(u.id);
        if(run)u.followThrough=undefined;
        else{
          u.attackAt=-1;
          if(u.raid)u.raid.phase="impact";
        }
        if(!groups.has(v))groups.set(v,[]);
        groups.get(v)!.push(s);
      }
      const walls=new Map<Soldier,Wall>();
      if(rules.soldierAI?.shieldSupport)for(const v of groups.keys()){
        if(v.meleeStyle==="shield")
          walls.set(v,shieldWall(v,this.index.nearby(v.x,v.y,7*v.stats.radius,v.team),this.terrain,time));
      }
      for(const {u,pike} of blocks.sort((a,b)=>a.u.id-b.u.id))this.blockCharge(u,pike,time);
      const totals=new Map<Soldier,number>();
      for(const {u,v,run,attackId} of strikes){
        // All accepted hits retain their ID. Health cannot go below zero.
        if(v.hp<=0){
          this.attackFacts?.hit(u,v,time,0,attackId);
          continue;
        }
        const actual=this.damage(u,v,(u.stats.damage+hit.bonus)*(run?hit.second:1),
          time,true,undefined,u,attackId,undefined,"batch");
        totals.set(v,(totals.get(v)??0)+actual);
      }
      const energies=new Map<Soldier,number>();
      for(const {u,v,run} of strikes){
        const mutual=groups.get(u)?.some(s=>s.u===v);
        const wall=walls.get(v);
        const cost=wall && frontalShield(v,u,rules)?wall.extra:0;
        energies.set(u,momentum.record(u,v,run?"second":mutual?"mutual":"first",cost)??0);
      }
      const pushed=new Set<Soldier>(),transferred=new Set<Soldier>();
      for(const [v,list] of [...groups].sort(([a],[b])=>a.id-b.id)){
        const source=list[0].u;
        const push=combinedPush(list,v,B.chargeKnockback);
        const origin={...source,x:push.x,y:push.y};
        const x=v.x,y=v.y;
        const wall=walls.get(v);
        if(wall && v.hp>0 && frontalShield(v,origin,rules)){
          push.distance*=1-wall.reduction;
          transferPush(v,wall,origin,push.distance,
            other=>!groups.has(other) && !transferred.has(other),
            (other,axis,amount)=>{
              const from={...source,x:other.x-axis.x,y:other.y-axis.y};
              const moved=displaceFrom(from,other,amount,this.terrain,this.index);
              if(moved>0){
                transferred.add(other);
                this.journal.publish({type:"knockback",amount:moved},time,source.id,other.id,other);
              }
            });
        }
        this.react(source,v,origin,totals.get(v)??0,time,true,push.distance);
        if(x!==v.x || y!==v.y)pushed.add(v);
        const duration=energies.has(v)?stunTicks(energies.get(v)!):this.hitStun(v,hit.stun);
        stagger(source,v,duration/B.hz,time,this.journal,duration);
      }
      for(const {u,v,run,heading,startX,startY,attackId} of strikes){
        const progress=(u.x-startX)*Math.sin(heading)-(u.y-startY)*Math.cos(heading);
        if(!run)u.chargeRound=(u.chargeRound??0)+1;
        if(u.hp>0 && progress > -R.interruptKnockback){
          if(!run)beginFollow(u,v,tick,rules,attackId);
          afterImpact(u,v,pushed.has(v),this.index,rules,energies.get(u),run);
        }
        this.journal.publish({type:"chargeImpact",amount:1,team:u.team},time,u.id,v.id,u);
        if(!run){
          resetChargeDistance(u);
          u.chargeSpent=true;
          u.chargeReadyAt=0;
          finishRaidImpact(u,time);
        }
      }
      return resolved;
    }

    // Only reciprocal first strikes due in this tick can form a pair.
    // Stage every qualified hit before death observers can cancel its attack ID.
    private resolveMutual(time:number,tick:number){
      const hit=rules.soldierAI!.impact!;
      const resolved=new Set<Soldier>();
      const due=(u:Soldier)=>u.kind==="cavalry" && u.attackAt>=0 && u.attackAt<=time &&
        !u.recharge && !u.followThrough && !u.coastingStep && (u.castUntil??0)<=time &&
        canCharge(u,time,this.terrain);
      const strikes:{u:Soldier;v:Soldier;attackId?:number;x:number;y:number;startX:number;startY:number}[]=[];
      const commit=(u:Soldier,v:Soldier)=>{
        strikes.push({u,v,startX:u.x,startY:u.y,attackId:this.attackFacts?.take(u.id),x:v.x,y:v.y});
        resolved.add(u);
        u.attackAt=-1;
        if(u.raid)u.raid.phase="impact";
      };
      for(const a of this.store.units){
        if(a.team!==0 || !due(a))continue;
        const b=this.store.get(a.attackTarget);
        if(!b || b.team===a.team || b.attackTarget!==a.id || !due(b) || !this.validImpact(a,b) || !this.validImpact(b,a))continue;
        const pa=this.stoppingPike(a,time),pb=this.stoppingPike(b,time);
        if(pa || pb){
          if(pa){this.blockCharge(a,pa,time);resolved.add(a);}
          if(pb){this.blockCharge(b,pb,time);resolved.add(b);}
          continue;
        }
        commit(a,b);
        commit(b,a);
      }
      const reactions:(()=>void)[]=[];
      for(const {u,v,attackId} of strikes)
        this.damage(u,v,u.stats.damage+hit.bonus,time,true,undefined,u,attackId,undefined,reactions);
      for(const apply of reactions)apply();
      const energies=new Map<number,number>();
      if(rules.soldierAI?.momentumControl)for(const {u,v} of strikes)
        energies.set(u.id,this.momentum!.record(u,v,"mutual")??0);
      for(const {u,v,attackId,x,y,startX,startY} of strikes){
        const energy=energies.get(u.id)??this.momentum?.record(u,v,"mutual");
        const duration=energies.has(v.id)?stunTicks(energies.get(v.id)!):hit.stun;
        stagger(u,v,duration/B.hz,time,this.journal,duration);
        u.chargeRound=(u.chargeRound??0)+1;
        if(u.hp>0){
          const reverse=(u.x-startX)*Math.sin(u.heading)-
            (u.y-startY)*Math.cos(u.heading);
          if(!rules.soldierAI?.momentumControl || reverse > -R.interruptKnockback)
            beginFollow(u,v,tick,rules,attackId);
          afterImpact(u,v,Math.hypot(v.x-x,v.y-y)>0,this.index,rules,energy);
        }
        this.journal.publish({type:"chargeImpact",amount:1,team:u.team},time,u.id,v.id,u);
        resetChargeDistance(u);
        u.chargeSpent=true;
        u.chargeReadyAt=0;
        finishRaidImpact(u,time);
      }
      return resolved;
    }

    private finished = false;
    finish(time: number): void {
      this.journal.assertWritable();
      if (this.finished) return;
      this.finished = true;
      this.momentum?.finish();
      this.attackFacts?.finish(this.store.units, time);
      // Terminal projectiles are cancelled, not resolved. Keep their final
      // positions available to the low-level trace, but not to the renderer.
      for (const impact of this.impacts) {
        if (impact.attackId !== undefined)
          this.attackFacts?.cancel(impact.source, impact.target, impact, time, impact.attackId, impact.id, "battleSettled");
        this.journal.publish({
          type: "impactCancelled", amount: 0, impactId: impact.id, dueTick: impact.dueTick,
          reason: "battleSettled",
          ...(impact.attackId === undefined ? {} : { attackId: impact.attackId }),
        }, time, impact.source, impact.target, impact);
      }
    }
    private reserve(u: Soldier, target: Soldier, time: number) {
      this.budget?.commit(u, target, this.terrain, this.guards.reduction(target,time));
    }

    private planAttack(u: Soldier, time: number, tick: number): Soldier | undefined {
      if (this.targeting && !canCharge(u, time, this.terrain))
        this.targeting.update(u, this.store, this.index, this.terrain, time, tick, this.budget);
      if (
        u.attackAt >= 0 || u.followThrough || u.preparingPike ||
        time < u.cooldown ||
        u.ranged?.mode === "retreating"
      )
        return;
      const target = this.store.get(u.target);
      if (!target || target.hp <= 0 || (strictEngagement && target.team === u.team)) return;
      if (this.budget && u.kind === "archer" && !u.hero && !u.garrison && this.budget.covered(target)) return;
      if (u.supportForward && !forwardOf(u, target, u.supportForward)) return;
      if (rules.cavalryTrial && canCharge(u, time, this.terrain) && !closeForCharge(u, target)) return;
      if (!legalThrust(behaviorOf(rules, u), u, target, this.index)) return;
      if (!this.terrain.canAttack(u, target, u.kind === "archer")) return;
      const range = this.terrain.attackRange(u);
      if (
        Math.hypot(target.x - u.x, target.y - u.y) >
        range + target.stats.radius
      )
        return;
      return target;
    }

    private startAttack(u: Soldier, target: Soldier, time: number) {
      const range = this.terrain.attackRange(u);
      u.attackStarted = time;
      this.attackFacts?.start(u, target, time);
      this.observeAttackStart?.(
        u,
        target,
        Math.hypot(target.x - u.x, target.y - u.y),
        range + target.stats.radius,
      );
      u.attackAt = time + u.stats.windup;
      u.attackTarget = target.id;
      if (!rules.soldierAI?.attackBatch) this.reserve(u, target, time);
      if (rules.frontline === "v2" || rules.frontline === "v3") u.attackSupportForward = u.supportForward;
      u.cooldown = time + u.stats.interval;
      u.moving = false;
    }

    private allocateAttacks(batch: Set<Soldier>, time: number, tick: number) {
      // Due attacks may have killed or stunned an actor, or turned a windup
      // into a launched arrow. Rebuild once before planning new attacks.
      this.budget!.begin(this.store, this.impacts, this.terrain, v => this.guards.reduction(v, time));
      const units = this.store.units;
      this.index.prepareTargetClaims(units);
      const plans: {u: Soldier; target: Soldier; distance: number}[] = [];
      for (const u of this.index.movementActors(units)) {
        if (!batch.has(u) || u.hp <= 0 || isControlled(u, time)) continue;
        const target = this.planAttack(u, time, tick);
        if (target) plans.push({u, target, distance: Math.hypot(u.x-target.x, u.y-target.y)});
      }

      // All first choices see the same budget. Prefer the closer shooter
      // for the last reservation; alternate exact ties across ticks.
      plans.sort((a,b) => a.target.id-b.target.id || a.distance-b.distance ||
        (tick % 2 ? a.u.id-b.u.id : b.u.id-a.u.id));
      const accepted: {u: Soldier; target: Soldier}[] = [];
      const overflow: Soldier[] = [];
      for (const plan of plans) {
        const {u, target} = plan;
        if (u.kind === "archer" && !u.hero && !u.garrison && this.budget!.covered(target)) {
          overflow.push(u);
          continue;
        }
        this.reserve(u, target, time);
        accepted.push(plan);
      }
      // Give displaced archers one same-tick search before any windups start.
      for (const u of overflow) {
        const target = this.planAttack(u, time, tick);
        if (!target) continue;
        this.reserve(u, target, time);
        accepted.push({u, target});
      }
      for (const {u, target} of accepted) this.startAttack(u, target, time);
    }

    tick(time: number, simulationTick?: number): void {
      this.journal.assertWritable();
      if (this.finished) return;
      this.store.setTime(time);
      this.guards.tick(time);
      this.budget?.begin(this.store, this.impacts, this.terrain, v => this.guards.reduction(v, time));
      this.momentum?.begin(this.store.units,simulationTick??tickAtTime(time));
      const resolved=rules.soldierAI?.contactBatch?this.resolveContacts(time,simulationTick??tickAtTime(time)):
        rules.soldierAI?.simultaneousCharge && this.store.units.length>=500 ?
        this.resolveMutual(time,simulationTick??tickAtTime(time)) : undefined;
      const units=this.store.units;
      const order=rules.soldierAI?.coordinatedPursuit && units.length>=500 ?
        balancedTurns(units,simulationTick??tickAtTime(time)) :
        this.priority && units.length>=500 ? this.priority.order(units,time,simulationTick??tickAtTime(time),
        id=>this.store.get(id),(u,v)=>canCharge(u,time,this.terrain) && closeForCharge(u,v) &&
          chargeTargets(u,v,this.index,this.terrain,chargeOptions(u,this.runEffects)).length>0) : units;
      const batch = rules.soldierAI?.attackBatch ? new Set<Soldier>() : undefined;
      const melee: {u: Soldier; target: Soldier; amount: number; attackId?: number}[] = [];
      const oldImpacts = this.impacts.length;
      for (const u of order) {
        if(resolved?.has(u))continue;
        if (this.attackFacts && (u.hp <= 0 || u.attackAt < 0))
          this.attackFacts.interrupt(u, time);
        if (u.hp <= 0) continue;
        if (isControlled(u, time)) {
          if(!rules.soldierAI?.momentumControl || (u.followThrough?.until??0)<=(simulationTick??tickAtTime(time)))
            u.followThrough = undefined;
          if (strictEngagement && u.attackAt >= 0) {
            u.attackAt = -1;
            this.attackFacts?.interrupt(u, time);
          }
          continue;
        }
        if (u.coastingStep) continue;
        if (time < (u.castUntil ?? 0)) continue;
        if (u.recharge) continue;
        // Pikes must face the rider: a flank hit is not magically countered.
        const hit = rules.soldierAI?.impact;
        const tick = simulationTick ?? tickAtTime(time);
        if (u.followThrough && ((rules.soldierAI?.momentumImpact && !this.momentum?.canFollow(u.id,u.followThrough.first)) ||
            tick > u.followThrough.until || !u.moving ||
            !this.terrain.sample(u.x,u.y).charge)) u.followThrough = undefined;
        if (!rules.soldierAI?.pikeInterception && (u.followThrough || canCharge(u, time, this.terrain))) {
          const pike=this.stoppingPike(u,time);
          if(pike){
            this.blockCharge(u,pike,time);
            continue;
          }
        }
        if (hit && u.followThrough) {
          const run = u.followThrough;
          const victim = nextContact(u,this.index,this.terrain,rules);
          if (victim) {
            u.followThrough = undefined;
            const oldX=victim.x,oldY=victim.y;
            this.damage(u,victim,(u.stats.damage+hit.bonus)*hit.second,time,true,undefined,u,run.attackId);
            const energy=this.momentum?.record(u,victim,"second");
            if(rules.soldierAI?.chargeWaves)
              afterImpact(u,victim,Math.hypot(victim.x-oldX,victim.y-oldY)>0,this.index,rules,energy,run);
            const duration=this.hitStun(victim,hit.stun);
            stagger(u,victim,duration/B.hz,time,this.journal,duration);
            this.journal.publish({type:"chargeImpact",amount:1,team:u.team},time,u.id,victim.id,u);
          }
          if (tick >= run.until || run.remaining <= 0) u.followThrough = undefined;
          continue;
        }
        if (u.attackAt >= 0 && time >= u.attackAt) {
          const target = this.store.get(u.attackTarget);
          const attackId = this.attackFacts?.take(u.id);
          const forward = u.attackSupportForward;
          u.attackAt = -1;
          if (!target || target.hp <= 0 || (strictEngagement && target.team === u.team)) {
            this.attackFacts?.cancel(u.id, u.attackTarget, u, time, attackId);
            if ((!target || target.hp <= 0) && this.targeting?.canRecover(u, this.terrain)) {
              this.index.changeTarget(u, -1);
              u.thinkAt = time;
              this.targeting.update(u, this.store, this.index, this.terrain, time, tick, this.budget, true);
            }
            continue;
          }
          const d = Math.hypot(target.x - u.x, target.y - u.y);
          const style = behaviorOf(rules, u);
          if ((style?.weapon === "reach" || style?.attackDot !== undefined) && (d > this.terrain.attackRange(u) + target.stats.radius ||
              !legalThrust(style, u, target, this.index))) {
            this.attackFacts?.cancel(u.id, target.id, target, time, attackId);
            continue;
          }
          if (forward && (!forwardOf(u, target, forward) ||
              d > this.terrain.attackRange(u) + target.stats.radius)) {
            this.attackFacts?.cancel(u.id, target.id, target, time, attackId);
            continue;
          }
          if (u.kind === "archer") {
            if (!this.terrain.canAttack(u, target, true) ||
                (strictEngagement && d > this.terrain.attackRange(u) + target.stats.radius)) {
              this.attackFacts?.cancel(u.id, target.id, target, time, attackId);
              continue;
            }
            const spell = u.hero && this.heroKind
              ? heroPolicy?.rangedSpell?.(this.heroKind)
              : undefined;
            const path = !spell
              ? piercingPath(u, target, this.runEffects)
              : undefined;
            this.schedule({
              id: this.nextImpact++,
              ...(attackId !== undefined ? { attackId } : {}),
              source: u.id,
              target: target.id,
              x: path?.endX ?? target.x,
              y: path?.endY ?? target.y,
              originX: u.x,
              originY: u.y,
              damage: u.stats.damage,
              radius: spell?.radius ?? 0,
              created: time,
              at:
                time +
                (spell
                  ? spell.delay
                  : (path ? Math.hypot(path.endX - u.x, path.endY - u.y) : d) /
                    B.projectileSpeed),
              kind: spell ? "spell" : "arrow",
              team: u.team,
              ...(path
                ? {
                    projectilePath: path,
                    piercing: true,
                    upgradeId: "piercing-arrows",
                  }
                : {}),
            });
            const volley = this.runEffects.get("projectileRule", "volley");
            if (volley && !u.team && !u.hero) {
              const count = (this.shots.get(u.id) ?? 0) + 1;
              this.shots.set(u.id, count);
              if (count % volley.every === 0) {
                const launchAt =
                  (Math.floor(time / rewardRules.volleyBeatSeconds) + 1) *
                  rewardRules.volleyBeatSeconds;
                this.schedule({
                  id: this.nextImpact++,
                  ...(attackId !== undefined ? { attackId } : {}),
                  source: u.id,
                  target: target.id,
                  x: target.x,
                  y: target.y,
                  originX: u.x,
                  originY: u.y,
                  damage: u.stats.damage * volley.multiplier,
                  radius: 0,
                  created: time,
                  launchAt,
                  at: launchAt + d / B.projectileSpeed,
                  kind: "arrow",
                  team: u.team,
                  upgradeId: volley.upgradeId,
                });
              }
            }
          } else if (
            d <=
            u.stats.range + target.stats.radius + B.meleeImpactTolerance
          ) {
            const targets = !rules.soldierAI?.contactBatch && canCharge(u, time, this.terrain)
              ? chargeTargets(
                  u,
                  target,
                  this.index,
                  this.terrain,
                  chargeOptions(u, this.runEffects),
                )
              : [];
            if (targets.length) {
              if (u.raid) u.raid.phase = "impact";
              const heading = u.heading;
              // Snapshot the cone before knockback moves its occupants. Each ID is resolved once.
              for (const [i, victim] of targets.entries()) {
                const dx = victim.x - u.x,
                  dy = victim.y - u.y;
                const dot =
                  (Math.sin(heading) * dx - Math.cos(heading) * dy) /
                  (Math.hypot(dx, dy) || 1);
                const falloff =
                  i === 0
                    ? 1
                    : R.secondaryDamage *
                      Math.max(R.frontalDot, dot) *
                      Math.max(
                        R.secondaryDistanceFloor,
                        1 - Math.hypot(dx, dy) / R.splashReach,
                      );
                const oldX=victim.x,oldY=victim.y;
                this.damage(
                  u,
                  victim,
                  hit ? u.stats.damage + hit.bonus : u.stats.damage * B.chargeMultiplier * falloff,
                  time,
                  true,
                  undefined,
                  u,
                  attackId,
                );
                const duration=hit?this.hitStun(victim,hit.stun):undefined;
                stagger(u,victim,duration===undefined?R.staggerSeconds:duration/B.hz,time,this.journal,duration);
                const energy=hit?this.momentum?.record(u,victim,"first"):undefined;
                if (hit) beginFollow(u,victim,tick,rules,attackId);
                if(rules.soldierAI?.chargeWaves){
                  u.chargeRound=(u.chargeRound??0)+1;
                  afterImpact(u,victim,Math.hypot(victim.x-oldX,victim.y-oldY)>0,this.index,rules,energy);
                }
              }
              this.journal.publish(
                { type: "chargeImpact", amount: targets.length, team: u.team },
                time,
                u.id,
                target.id,
                u,
              );
              resetChargeDistance(u);
              if (rules.cavalryTrial) u.chargeSpent = true;
              u.chargeReadyAt = rules.soldierAI?.chargeWaves ? 0 : time + B.chargeCooldown;
              finishRaidImpact(u, time);
              if (!rules.cavalryTrial) reformRider(u, time, this.runEffects, this.terrain);
            } else {
              if (rules.cavalryTrial && u.kind === "cavalry") {
                u.chargeSpent = true;
                resetChargeDistance(u);
              }
              const amount = u.stats.damage * this.guards.heldStrike(u, time);
              if (batch) melee.push({u, target, amount, attackId});
              else this.damage(u, target, amount, time, false, undefined, u, attackId);
            }
          } else {
            this.attackFacts?.cancel(u.id, target.id, target, time, attackId);
          }
        }
        if (batch) batch.add(u);
        else {
          const target = this.planAttack(u, time, tick);
          if (target) this.startAttack(u, target, time);
        }
      }
      if (batch) {
        // Every valid due strike survives the death of its source this tick.
        // Delay displacement until all damage has been applied.
        const reactions: (()=>void)[] = [];
        melee.sort((a,b) => a.u.id-b.u.id);
        for (const {u,target,amount,attackId} of melee)
          this.damage(u,target,amount,time,false,undefined,u,attackId,undefined,reactions);
        for (const react of reactions) react();
        // Impacts are consumed backwards. Within the new volley resolve
        // earlier arrivals first, regardless of shooter enumeration order.
        if (this.impacts.length > oldImpacts+1) {
          const shots = this.impacts.splice(oldImpacts);
          shots.sort((a,b) => b.at-a.at || b.source-a.source);
          this.impacts.push(...shots);
        }
        this.allocateAttacks(batch, time, simulationTick ?? tickAtTime(time));
      }
      for (let i = this.impacts.length - 1; i >= 0; i--) {
        const impact = this.impacts[i];
        const source = this.store.get(impact.source);
        if (
          impact.sessionId !== this.journal.sessionId ||
          !source ||
          (impact.kind === "slash" && source.hp <= 0) ||
          ((impact.skill || impact.upgradeId === "focused-volley") &&
            !impact.launched &&
            source.hp <= 0)
        ) {
          if (impact.attackId !== undefined)
            this.attackFacts?.cancel(impact.source, impact.target, impact, time, impact.attackId, impact.id);
          this.journal.publish(
            {
              type: "impactCancelled",
              amount: 0,
              impactId: impact.id,
              dueTick: impact.dueTick,
              ...(impact.attackId === undefined ? {} : { attackId: impact.attackId }),
            },
            time,
            impact.source,
            impact.target,
            impact,
          );
          this.impacts.splice(i, 1);
          continue;
        }
        if (!impact.launched && time >= (impact.launchAt ?? impact.created)) {
          impact.launched = true;
          this.journal.publish(
            {
              type: "projectileLaunched",
              amount: 0,
              impactId: impact.id,
              dueTick: impact.dueTick,
              ...(impact.attackId === undefined ? {} : { attackId: impact.attackId }),
            },
            time,
            impact.source,
            impact.target,
            impact,
          );
        }
        // A melee skill belongs to its caster, never to a distant ground target.
        if (impact.kind === "slash") {
          impact.x = source.x;
          impact.y = source.y;
        }
        if (
          (impact.kind === "arrow" || impact.kind === "volley") &&
          !impact.projectilePath
        ) {
          const target = this.store.get(impact.target);
          if (target && target.hp > 0) {
            impact.x = target.x;
            impact.y = target.y;
          }
          if (
            !this.terrain.canAttack(
              { x: impact.originX, y: impact.originY },
              impact,
              true,
            )
          ) {
            if (impact.attackId !== undefined)
              this.attackFacts?.cancel(impact.source, impact.target, impact, time, impact.attackId, impact.id);
            this.journal.publish(
              {
                type: "impactCancelled",
                amount: 0,
                impactId: impact.id,
                dueTick: impact.dueTick,
                ...(impact.attackId === undefined ? {} : { attackId: impact.attackId }),
              },
              time,
              impact.source,
              impact.target,
              impact,
            );
            this.impacts.splice(i, 1);
            continue;
          }
        }
        if (impact.projectilePath && impact.launched) {
          const finished = stepPiercing(
            impact,
            time,
            this.index,
            (target, multiplier) =>
              this.damage(
                source,
                target,
                impact.damage * multiplier,
                time,
                false,
                undefined,
                { x: impact.originX, y: impact.originY },
                impact.attackId,
                impact.id,
              ),
            (point) =>
              this.terrain.canArrowTravel(
                { x: impact.originX, y: impact.originY },
                {
                  x: impact.projectilePath!.endX,
                  y: impact.projectilePath!.endY,
                },
                Math.hypot(point.x - impact.originX, point.y - impact.originY) /
                  Math.max(
                    1,
                    Math.hypot(
                      impact.projectilePath!.endX - impact.originX,
                      impact.projectilePath!.endY - impact.originY,
                    ),
                  ),
              ),
          );
          if (!finished) continue;
        } else {
          if (
            simulationTick === undefined
              ? impact.at > time
              : impact.dueTick > simulationTick
          )
            continue;
          const targets =
            impact.radius > 0
              ? this.index
                  .nearby(
                    impact.x,
                    impact.y,
                    impact.radius,
                    impact.team === 0 ? 1 : 0,
                  )
                  .filter(
                    (u) =>
                      u.hp > 0 &&
                      Math.hypot(u.x - impact.x, u.y - impact.y) <= impact.radius,
                  )
                  .sort(
                    (a, b) =>
                      Math.hypot(a.x - impact.x, a.y - impact.y) -
                        Math.hypot(b.x - impact.x, b.y - impact.y) || a.id - b.id,
                  )
                  .slice(0, impact.maxTargets ?? Infinity)
              : [this.store.get(impact.target)].filter((u): u is Soldier =>
                  Boolean(u && u.hp > 0),
                );
          if (targets.length === 0 && impact.attackId !== undefined)
            this.attackFacts?.cancel(impact.source, impact.target, impact, time, impact.attackId, impact.id);
          for (const target of targets) {
            const damage = this.damage(
              source,
              target,
              impact.damage *
                skillDamageMultiplier(
                  impact,
                  target,
                  time,
                  this.runEffects,
                  this.index,
                ),
              time,
              false,
              impact.knockback,
              impact.kind === "slash"
                ? source
                : { x: impact.originX, y: impact.originY },
              impact.attackId,
              impact.id,
            );
            if (impact.skill && damage > 0) {
              this.journal.publish(
                {
                  type: "skillHit",
                  skill: impact.skill,
                  castId: impact.castId!,
                  amount: damage,
                  killed: target.hp <= 0,
                },
                time,
                source.id,
                target.id,
                target,
              );
              if (impact.controlSeconds)
                stagger(
                  source,
                  target,
                  impact.controlSeconds,
                  time,
                  this.journal,
                );
            }
          }
        }
        const aftershock = this.runEffects.get("skillRule", "aftershock");
        if (
          aftershock &&
          impact.team === 0 &&
          impact.skill === "mage" &&
          !impact.aftershock
        ) {
          this.schedule({
            ...impact,
            id: this.nextImpact++,
            created: time,
            launchAt: time,
            at: time + aftershock.seconds,
            radius: aftershock.radius,
            telegraphRadius: aftershock.radius,
            damage: impact.damage * aftershock.multiplier,
            maxTargets: aftershock.targets,
            aftershock: true,
            launched: true,
            controlSeconds: 0,
            upgradeId: aftershock.upgradeId,
          });
        }
        if (impact.kind !== "arrow")
          this.journal.present(
            impact.kind,
            impact.radius || 12,
            time,
            impact.source,
            impact.target,
            impact,
          );
        this.journal.publish(
          {
            type: "impactResolved",
            amount: 0,
            impactId: impact.id,
            dueTick: impact.dueTick,
            ...(impact.attackId === undefined ? {} : { attackId: impact.attackId }),
          },
          time,
          impact.source,
          impact.target,
          impact,
        );
        this.impacts.splice(i, 1);
      }
      this.momentum?.end(units);
      this.journal.expire(time);
    }
    useSkill(hero: Soldier, time: number): boolean {
      return this.requestSkill(hero, time) === "cast";
    }
    requestSkill(hero: Soldier, time: number): SkillStatus {
      this.journal.assertWritable();
      if (this.finished) return "noTarget";
      if (this.heroKind === undefined || !heroPolicy) return "noTarget";
      const unavailable = heroPolicy.status(hero, this.skillReadyAt, time);
      if (unavailable) return unavailable;
      const plans = heroPolicy.plan(
        hero,
        this.heroKind,
        time,
        this.index,
        this.terrain,
      );
      if (!plans.length) return "noTarget";
      const castId = this.nextImpact;
      for (const plan of plans)
        this.schedule({ ...plan, castId, id: this.nextImpact++ });
      const rule = heroPolicy.skills[this.heroKind];
      hero.attackStarted = time;
      hero.attackAt = -1;
      hero.castUntil = time + rule.windup;
      hero.cooldown = Math.max(hero.cooldown, hero.castUntil);
      const drill = this.runEffects.get("skillRule", "cooldown");
      this.skillReadyAt =
        time +
        rule.cooldown *
          (1 -
            Math.min(
              rewardRules.skillCooldownReductionCap,
              (drill?.multiplier ?? 0) * (drill?.stacks ?? 0),
            ));
      this.guards.guard(hero, time);
      this.journal.publish(
        {
          type: "skillCast",
          amount: 0,
          skill: this.heroKind,
          castId,
          killed: false,
        },
        time,
        hero.id,
        plans[0].target,
        plans[0],
      );
      return "cast";
    }
  }

  return { CombatSystem };
}

export type CombatSystem = InstanceType<ReturnType<typeof createCombat>["CombatSystem"]>;

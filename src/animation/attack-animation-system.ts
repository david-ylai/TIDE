import type { ArmyGroup, BattleState } from "../app/game-types";
import type { SoldierStore } from "../army/soldier-store";
import { attackAnimations, semanticAttackPhase } from "../data/attack-animations";
import type { AttackDamagePayload, AttackEvent, AttackType } from "./animation-types";
import { SoldierActionState } from "./animation-types";
import { FrontlineSystem } from "../army/frontline-system";
import { balance } from "../data/balance";

export interface AttackTimelineCallbacks {
  release(event: AttackEvent): void;
  impact(event: AttackEvent): void;
}

export class AttackAnimationSystem {
  private readonly frontline = new FrontlineSystem();
  private nextEventId = 1;

  schedule(
    battle: BattleState,
    store: SoldierStore,
    attacker: ArmyGroup,
    target: ArmyGroup,
    type: AttackType,
    payload: AttackDamagePayload
  ): AttackEvent | null {
    if (this.hasPendingAttack(battle, attacker.id)) return null;
    const profile = attackAnimations[type];
    const durationTicks = Math.max(1, Math.ceil(profile.durationSeconds * balance.simulationHz));
    const startTick = battle.simulationTick;
    const releaseTick = profile.releasePhase === null
      ? startTick
      : startTick + Math.max(1, Math.round(durationTicks * profile.releasePhase));
    const impactTick = type === "bow"
      ? releaseTick + Math.max(1, Math.round(profile.projectileFlightSeconds * balance.simulationHz))
      : startTick + Math.max(1, Math.round(durationTicks * profile.impactPhase));
    const recoveryEndTick = Math.max(startTick + durationTicks, impactTick + 1);
    this.frontline.faceTarget(attacker, target, store);
    const visualSoldierIds = this.frontline.selectVisualAttackers(attacker, store, battle.animationQuality);
    const event: AttackEvent = {
      id: this.nextEventId,
      attackerGroupId: attacker.id,
      attackerSoldierId: visualSoldierIds[0] ?? 0,
      targetGroupId: target.id,
      visualSoldierIds,
      actionStartTick: startTick,
      releaseTick,
      impactTick,
      recoveryEndTick,
      actionDurationTicks: Math.max(1, recoveryEndTick - startTick),
      attackType: type,
      damagePayload: payload,
      resolvedFlag: false,
      projectileTriggered: false
    };
    this.nextEventId += 1;
    battle.attackEvents.push(event);
    for (const id of visualSoldierIds) {
      store.actionStates[id] = SoldierActionState.Windup;
      store.actionStartTicks[id] = startTick;
      store.actionDurations[id] = event.actionDurationTicks;
      store.animationPhases[id] = 0;
      store.targetGroupIds[id] = target.id;
      store.hitTriggeredFlags[id] = 0;
      store.projectileTriggeredFlags[id] = 0;
      store.lastAttackTicks[id] = startTick;
    }
    return event;
  }

  update(battle: BattleState, store: SoldierStore, callbacks: AttackTimelineCallbacks): void {
    const tick = battle.simulationTick;
    this.updateHitReactions(store, tick);
    for (const event of battle.attackEvents) {
      this.updateEventSoldiers(event, store, tick);
      if (event.attackType === "bow" && !event.projectileTriggered && tick >= event.releaseTick) {
        event.projectileTriggered = true;
        for (const id of event.visualSoldierIds) store.projectileTriggeredFlags[id] = 1;
        callbacks.release(event);
      }
      if (!event.resolvedFlag && tick >= event.impactTick) {
        event.resolvedFlag = true;
        for (const id of event.visualSoldierIds) store.hitTriggeredFlags[id] = 1;
        callbacks.impact(event);
      }
    }
    this.compactCompletedEvents(battle, tick);
  }

  hasPendingAttack(battle: BattleState, groupId: number): boolean {
    return battle.attackEvents.some(event => event.attackerGroupId === groupId && battle.simulationTick <= event.recoveryEndTick);
  }

  private updateEventSoldiers(event: AttackEvent, store: SoldierStore, tick: number): void {
    const profile = attackAnimations[event.attackType];
    for (const id of event.visualSoldierIds) {
      if (!store.aliveFlags[id] || store.actionStates[id] === SoldierActionState.Hit) continue;
      const phaseOffsetTicks = store.phaseOffsets[id] * balance.simulationHz;
      const rawPhase = clamp01((tick - event.actionStartTick + phaseOffsetTicks) / event.actionDurationTicks);
      const syncTick = event.attackType === "bow" ? event.releaseTick : event.impactTick;
      const syncPhase = event.attackType === "bow" ? (profile.releasePhase ?? profile.impactPhase) : profile.impactPhase;
      const phase = tick < syncTick
        ? Math.min(rawPhase, Math.max(0, syncPhase - 0.001))
        : Math.max(rawPhase, syncPhase);
      store.animationPhases[id] = phase;
      const semantic = semanticAttackPhase(event.attackType, phase);
      if (semantic === "RECOVERY" || semantic === "RETURN") store.actionStates[id] = SoldierActionState.Recovery;
      else if (phase < profile.windupEndPhase) store.actionStates[id] = SoldierActionState.Windup;
      else store.actionStates[id] = SoldierActionState.Strike;
      if (tick >= event.recoveryEndTick) {
        store.actionStates[id] = SoldierActionState.Ready;
        store.animationPhases[id] = 0;
      }
    }
  }

  private updateHitReactions(store: SoldierStore, tick: number): void {
    for (let id = 0; id < store.createdCount; id += 1) {
      if (store.actionStates[id] !== SoldierActionState.Hit) continue;
      const duration = Math.max(1, store.actionDurations[id]);
      const phase = clamp01((tick - store.actionStartTicks[id]) / duration);
      store.animationPhases[id] = phase;
      if (phase >= 1 && store.aliveFlags[id]) {
        store.actionStates[id] = SoldierActionState.Ready;
        store.hitTriggeredFlags[id] = 0;
      }
    }
  }

  private compactCompletedEvents(battle: BattleState, tick: number): void {
    let write = 0;
    for (let read = 0; read < battle.attackEvents.length; read += 1) {
      const event = battle.attackEvents[read];
      if (tick > event.recoveryEndTick && event.resolvedFlag) continue;
      battle.attackEvents[write] = event;
      write += 1;
    }
    battle.attackEvents.length = write;
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

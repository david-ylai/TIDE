import type { Side, TroopTypeId } from "../app/game-types";
import { balance } from "../data/balance";
import { SoldierActionState } from "../animation/animation-types";

export const enum SoldierState {
  Idle = 0,
  Moving = 1,
  Fighting = 2,
  Dying = 3,
  Dead = 4
}

export interface SoldierStoreSnapshot {
  capacity: number;
  created: number;
  alive: number;
}

const troopIndexes: Record<TroopTypeId, number> = { swordsman: 0, phalanx: 1, archer: 2 };

export class SoldierStore {
  positionsX: Float32Array;
  positionsY: Float32Array;
  previousPositionsX: Float32Array;
  previousPositionsY: Float32Array;
  formationOffsetX: Float32Array;
  formationOffsetY: Float32Array;
  visualOffsetX: Float32Array;
  visualOffsetY: Float32Array;
  groupIds: Uint32Array;
  troopTypeIds: Uint8Array;
  sideIds: Uint8Array;
  states: Uint8Array;
  animationPhases: Float32Array;
  locomotionPhases: Float32Array;
  actionStates: Uint8Array;
  actionStartTicks: Uint32Array;
  actionDurations: Uint16Array;
  attackVariants: Uint8Array;
  phaseOffsets: Float32Array;
  facingAngles: Float32Array;
  targetGroupIds: Uint32Array;
  frontlineFlags: Uint8Array;
  hitTriggeredFlags: Uint8Array;
  projectileTriggeredFlags: Uint8Array;
  lastAttackTicks: Uint32Array;
  aliveFlags: Uint8Array;
  lodFlags: Uint8Array;
  private nextId = 0;
  private aliveCount = 0;

  constructor(initialCapacity = 1024) {
    this.positionsX = new Float32Array(initialCapacity);
    this.positionsY = new Float32Array(initialCapacity);
    this.previousPositionsX = new Float32Array(initialCapacity);
    this.previousPositionsY = new Float32Array(initialCapacity);
    this.formationOffsetX = new Float32Array(initialCapacity);
    this.formationOffsetY = new Float32Array(initialCapacity);
    this.visualOffsetX = new Float32Array(initialCapacity);
    this.visualOffsetY = new Float32Array(initialCapacity);
    this.groupIds = new Uint32Array(initialCapacity);
    this.troopTypeIds = new Uint8Array(initialCapacity);
    this.sideIds = new Uint8Array(initialCapacity);
    this.states = new Uint8Array(initialCapacity);
    this.animationPhases = new Float32Array(initialCapacity);
    this.locomotionPhases = new Float32Array(initialCapacity);
    this.actionStates = new Uint8Array(initialCapacity);
    this.actionStartTicks = new Uint32Array(initialCapacity);
    this.actionDurations = new Uint16Array(initialCapacity);
    this.attackVariants = new Uint8Array(initialCapacity);
    this.phaseOffsets = new Float32Array(initialCapacity);
    this.facingAngles = new Float32Array(initialCapacity);
    this.targetGroupIds = new Uint32Array(initialCapacity);
    this.frontlineFlags = new Uint8Array(initialCapacity);
    this.hitTriggeredFlags = new Uint8Array(initialCapacity);
    this.projectileTriggeredFlags = new Uint8Array(initialCapacity);
    this.lastAttackTicks = new Uint32Array(initialCapacity);
    this.aliveFlags = new Uint8Array(initialCapacity);
    this.lodFlags = new Uint8Array(initialCapacity);
  }

  get capacity(): number {
    return this.positionsX.length;
  }

  get createdCount(): number {
    return this.nextId;
  }

  getAliveCount(): number {
    return this.aliveCount;
  }

  countCreated(side?: Side, troopTypeId?: TroopTypeId): number {
    return this.countMatching(side, troopTypeId);
  }

  countAlive(side?: Side, troopTypeId?: TroopTypeId): number {
    return this.countMatching(side, troopTypeId, id => this.aliveFlags[id] === 1);
  }

  countDying(side?: Side, troopTypeId?: TroopTypeId): number {
    return this.countMatching(side, troopTypeId, id => this.states[id] === SoldierState.Dying);
  }

  countDead(side?: Side, troopTypeId?: TroopTypeId): number {
    return this.countMatching(side, troopTypeId, id => this.states[id] === SoldierState.Dead);
  }

  createSoldier(groupId: number, troopTypeId: number, side: Side, x: number, y: number, offsetX: number, offsetY: number): number {
    if (this.nextId >= balance.maxTechnicalSoldiers) {
      throw new Error(`士兵數量超過技術安全限制 ${balance.maxTechnicalSoldiers}。請調整 balance.maxTechnicalSoldiers。`);
    }
    this.ensureCapacity(this.nextId + 1);
    const id = this.nextId;
    this.nextId += 1;
    this.positionsX[id] = x + offsetX;
    this.positionsY[id] = y + offsetY;
    this.previousPositionsX[id] = this.positionsX[id];
    this.previousPositionsY[id] = this.positionsY[id];
    this.formationOffsetX[id] = 0;
    this.formationOffsetY[id] = 0;
    this.visualOffsetX[id] = offsetX;
    this.visualOffsetY[id] = offsetY;
    this.groupIds[id] = groupId;
    this.troopTypeIds[id] = troopTypeId;
    this.sideIds[id] = side === "player" ? 0 : 1;
    this.states[id] = SoldierState.Idle;
    this.animationPhases[id] = 0;
    this.locomotionPhases[id] = (id % 97) / 97;
    this.actionStates[id] = SoldierActionState.Idle;
    this.actionStartTicks[id] = 0;
    this.actionDurations[id] = 0;
    this.attackVariants[id] = (id * 17 + groupId * 13 + troopTypeId * 7) % 3;
    this.phaseOffsets[id] = deterministicPhaseOffset(id, groupId, troopTypeId);
    this.facingAngles[id] = side === "player" ? 0 : Math.PI;
    this.targetGroupIds[id] = 0;
    this.frontlineFlags[id] = 0;
    this.hitTriggeredFlags[id] = 0;
    this.projectileTriggeredFlags[id] = 0;
    this.lastAttackTicks[id] = 0;
    this.aliveFlags[id] = 1;
    this.lodFlags[id] = 0;
    this.aliveCount += 1;
    return id;
  }

  createBatch(groupId: number, troopTypeId: number, side: Side, count: number, x: number, y: number, offsets: Array<{ x: number; y: number }>): number[] {
    const ids: number[] = [];
    for (let i = 0; i < count; i += 1) {
      const offset = offsets[i] ?? { x: 0, y: 0 };
      ids.push(this.createSoldier(groupId, troopTypeId, side, x, y, offset.x, offset.y));
    }
    return ids;
  }

  markDead(id: number, currentTick = 0): void {
    if (this.aliveFlags[id] === 0) return;
    this.aliveFlags[id] = 0;
    this.states[id] = SoldierState.Dying;
    this.actionStates[id] = SoldierActionState.Dying;
    this.actionStartTicks[id] = currentTick;
    this.actionDurations[id] = Math.round(balance.deathAnimationSeconds * balance.simulationHz);
    this.animationPhases[id] = 0;
    this.aliveCount -= 1;
  }

  markBatchDead(ids: number[], currentTick = 0): void {
    for (const id of ids) this.markDead(id, currentTick);
  }

  markHit(id: number, currentTick: number, durationTicks = 4): void {
    if (!this.aliveFlags[id] || this.actionStates[id] === SoldierActionState.Dying) return;
    this.actionStates[id] = SoldierActionState.Hit;
    this.actionStartTicks[id] = currentTick;
    this.actionDurations[id] = Math.max(1, durationTicks);
    this.animationPhases[id] = 0;
    this.hitTriggeredFlags[id] = 1;
  }

  updateDying(dt: number): void {
    for (let id = 0; id < this.nextId; id += 1) {
      if (this.states[id] !== SoldierState.Dying) continue;
      this.animationPhases[id] += dt / balance.deathAnimationSeconds;
      if (this.animationPhases[id] >= 1) {
        this.states[id] = SoldierState.Dead;
        this.actionStates[id] = SoldierActionState.Dying;
      }
    }
  }

  aliveInGroup(groupId: number): number {
    let count = 0;
    for (let i = 0; i < this.nextId; i += 1) {
      if (this.aliveFlags[i] && this.groupIds[i] === groupId) count += 1;
    }
    return count;
  }

  livingSoldiersInGroup(groupId: number, limit = Number.MAX_SAFE_INTEGER): number[] {
    const ids: number[] = [];
    for (let i = 0; i < this.nextId && ids.length < limit; i += 1) {
      if (this.aliveFlags[i] && this.groupIds[i] === groupId) ids.push(i);
    }
    return ids;
  }

  snapshot(): SoldierStoreSnapshot {
    return { capacity: this.capacity, created: this.createdCount, alive: this.aliveCount };
  }

  memoryEstimateBytes(): number {
    return this.positionsX.byteLength + this.positionsY.byteLength +
      this.previousPositionsX.byteLength + this.previousPositionsY.byteLength +
      this.formationOffsetX.byteLength + this.formationOffsetY.byteLength +
      this.visualOffsetX.byteLength + this.visualOffsetY.byteLength +
      this.groupIds.byteLength + this.troopTypeIds.byteLength + this.sideIds.byteLength +
      this.states.byteLength + this.animationPhases.byteLength + this.locomotionPhases.byteLength +
      this.actionStates.byteLength + this.actionStartTicks.byteLength + this.actionDurations.byteLength +
      this.attackVariants.byteLength + this.phaseOffsets.byteLength + this.facingAngles.byteLength +
      this.targetGroupIds.byteLength + this.frontlineFlags.byteLength + this.hitTriggeredFlags.byteLength +
      this.projectileTriggeredFlags.byteLength + this.lastAttackTicks.byteLength +
      this.aliveFlags.byteLength + this.lodFlags.byteLength;
  }

  private countMatching(side?: Side, troopTypeId?: TroopTypeId, predicate: (id: number) => boolean = () => true): number {
    const sideId = side === undefined ? null : side === "player" ? 0 : 1;
    const troopId = troopTypeId === undefined ? null : troopIndexes[troopTypeId];
    let count = 0;
    for (let id = 0; id < this.nextId; id += 1) {
      if (sideId !== null && this.sideIds[id] !== sideId) continue;
      if (troopId !== null && this.troopTypeIds[id] !== troopId) continue;
      if (predicate(id)) count += 1;
    }
    return count;
  }

  private ensureCapacity(required: number): void {
    if (required <= this.capacity) return;
    let nextCapacity = this.capacity;
    while (nextCapacity < required) nextCapacity *= 2;
    this.positionsX = growFloat(this.positionsX, nextCapacity);
    this.positionsY = growFloat(this.positionsY, nextCapacity);
    this.previousPositionsX = growFloat(this.previousPositionsX, nextCapacity);
    this.previousPositionsY = growFloat(this.previousPositionsY, nextCapacity);
    this.formationOffsetX = growFloat(this.formationOffsetX, nextCapacity);
    this.formationOffsetY = growFloat(this.formationOffsetY, nextCapacity);
    this.visualOffsetX = growFloat(this.visualOffsetX, nextCapacity);
    this.visualOffsetY = growFloat(this.visualOffsetY, nextCapacity);
    this.groupIds = growUint32(this.groupIds, nextCapacity);
    this.troopTypeIds = growUint8(this.troopTypeIds, nextCapacity);
    this.sideIds = growUint8(this.sideIds, nextCapacity);
    this.states = growUint8(this.states, nextCapacity);
    this.animationPhases = growFloat(this.animationPhases, nextCapacity);
    this.locomotionPhases = growFloat(this.locomotionPhases, nextCapacity);
    this.actionStates = growUint8(this.actionStates, nextCapacity);
    this.actionStartTicks = growUint32(this.actionStartTicks, nextCapacity);
    this.actionDurations = growUint16(this.actionDurations, nextCapacity);
    this.attackVariants = growUint8(this.attackVariants, nextCapacity);
    this.phaseOffsets = growFloat(this.phaseOffsets, nextCapacity);
    this.facingAngles = growFloat(this.facingAngles, nextCapacity);
    this.targetGroupIds = growUint32(this.targetGroupIds, nextCapacity);
    this.frontlineFlags = growUint8(this.frontlineFlags, nextCapacity);
    this.hitTriggeredFlags = growUint8(this.hitTriggeredFlags, nextCapacity);
    this.projectileTriggeredFlags = growUint8(this.projectileTriggeredFlags, nextCapacity);
    this.lastAttackTicks = growUint32(this.lastAttackTicks, nextCapacity);
    this.aliveFlags = growUint8(this.aliveFlags, nextCapacity);
    this.lodFlags = growUint8(this.lodFlags, nextCapacity);
  }
}

function growFloat(source: Float32Array, capacity: number): Float32Array {
  const next = new Float32Array(capacity);
  next.set(source);
  return next;
}

function growUint8(source: Uint8Array, capacity: number): Uint8Array {
  const next = new Uint8Array(capacity);
  next.set(source);
  return next;
}

function growUint32(source: Uint32Array, capacity: number): Uint32Array {
  const next = new Uint32Array(capacity);
  next.set(source);
  return next;
}

function growUint16(source: Uint16Array, capacity: number): Uint16Array {
  const next = new Uint16Array(capacity);
  next.set(source);
  return next;
}

function deterministicPhaseOffset(id: number, groupId: number, troopTypeId: number): number {
  const unit = ((id * 73 + groupId * 37 + troopTypeId * 101) % 997) / 997;
  if (troopTypeId === 1) return unit * 0.12;
  if (troopTypeId === 2) return unit * (id % 4 === 0 ? 0.35 : 0.18);
  return unit * 0.15;
}

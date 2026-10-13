import type { BattleState, VisualEffect, VisualProjectile } from "../app/game-types";

type ProjectileInput = Omit<VisualProjectile, "age">;
type EffectInput = Omit<VisualEffect, "age">;

interface VisualPools {
  projectiles: VisualProjectile[];
  effects: VisualEffect[];
}

const pools = new WeakMap<BattleState, VisualPools>();

export function spawnProjectile(battle: BattleState, input: ProjectileInput): VisualProjectile {
  const pool = getPools(battle).projectiles;
  const projectile = pool.pop() ?? emptyProjectile();
  projectile.x = input.x;
  projectile.y = input.y;
  projectile.targetX = input.targetX;
  projectile.targetY = input.targetY;
  projectile.age = 0;
  projectile.ttl = input.ttl;
  projectile.side = input.side;
  projectile.kind = input.kind;
  projectile.arcHeight = input.arcHeight;
  projectile.attackEventId = input.attackEventId;
  battle.projectiles.push(projectile);
  return projectile;
}

export function spawnEffect(battle: BattleState, input: EffectInput): VisualEffect {
  const pool = getPools(battle).effects;
  const effect = pool.pop() ?? emptyEffect();
  effect.x = input.x;
  effect.y = input.y;
  effect.age = 0;
  effect.ttl = input.ttl;
  effect.radius = input.radius;
  effect.kind = input.kind;
  effect.side = input.side;
  battle.effects.push(effect);
  return effect;
}

export function updateVisualPools(battle: BattleState, dt: number): void {
  const pool = getPools(battle);
  let projectileWrite = 0;
  for (let read = 0; read < battle.projectiles.length; read += 1) {
    const projectile = battle.projectiles[read];
    projectile.age += dt;
    if (projectile.age >= projectile.ttl) {
      pool.projectiles.push(projectile);
      continue;
    }
    battle.projectiles[projectileWrite] = projectile;
    projectileWrite += 1;
  }
  battle.projectiles.length = projectileWrite;

  let effectWrite = 0;
  for (let read = 0; read < battle.effects.length; read += 1) {
    const effect = battle.effects[read];
    effect.age += dt;
    if (effect.age >= effect.ttl) {
      pool.effects.push(effect);
      continue;
    }
    battle.effects[effectWrite] = effect;
    effectWrite += 1;
  }
  battle.effects.length = effectWrite;
}

export function trimProjectileVisuals(battle: BattleState, maximum: number): void {
  const remove = Math.max(0, battle.projectiles.length - Math.max(0, maximum));
  if (remove === 0) return;
  const pool = getPools(battle).projectiles;
  for (let index = 0; index < remove; index += 1) pool.push(battle.projectiles[index]);
  battle.projectiles.copyWithin(0, remove);
  battle.projectiles.length -= remove;
}

export function trimEffectVisuals(battle: BattleState, maximum: number): void {
  const remove = Math.max(0, battle.effects.length - Math.max(0, maximum));
  if (remove === 0) return;
  const pool = getPools(battle).effects;
  for (let index = 0; index < remove; index += 1) pool.push(battle.effects[index]);
  battle.effects.copyWithin(0, remove);
  battle.effects.length -= remove;
}

function getPools(battle: BattleState): VisualPools {
  let value = pools.get(battle);
  if (!value) {
    value = { projectiles: [], effects: [] };
    pools.set(battle, value);
  }
  return value;
}

function emptyProjectile(): VisualProjectile {
  return {
    x: 0,
    y: 0,
    targetX: 0,
    targetY: 0,
    age: 0,
    ttl: 0,
    side: "player",
    kind: "arrow",
    arcHeight: 0,
    attackEventId: 0
  };
}

function emptyEffect(): VisualEffect {
  return { x: 0, y: 0, age: 0, ttl: 0, kind: "hit" };
}

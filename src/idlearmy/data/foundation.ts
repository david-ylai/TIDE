import { idleArmyPrototypeRules } from "./prototype-battle-rules";

export const idleArmyRules = {
  playerFormationLimit: 40,
  initialSoldiers: 10,
  battleSeconds: 120,
  normalQualityBreakpoints: [11, 21],
  tiers: {
    normal: { soldierLimit: 20, levelLimit: 30 },
    advanced: { soldierLimit: 25, levelLimit: 10 },
  },
} as const;

/** Reuse prototype contact spacing; not a finalized separation or push-force value. */
export const prototypeOpposingContactScale = idleArmyPrototypeRules.balance.softCollision;

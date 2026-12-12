import type { MeleeBehavior, MeleeStyleId } from "../../battle-core/melee-behavior";

/** C.1 Sandbox only. Physical stats and body radii keep the existing V4 profiles. */
export const prototypeMeleeBehaviors = {
  sword: {
    weapon: "short", preferredGap: 3.5, ranks: 2, cohesionRadii: 23, wingRadii: 23,
    flankFormation: true, supportFromRear: false,
  },
  shield: {
    weapon: "short", preferredGap: 1.8, ranks: 2, cohesionRadii: 16, wingRadii: 8,
    flankFormation: false, supportFromRear: false, frontDefense: { dot: .7, damageFactor: .8 },
  },
  pike: {
    weapon: "reach", preferredGap: 21, ranks: 3, cohesionRadii: 23, wingRadii: 17,
    flankFormation: true, supportFromRear: true, rearProbeSeconds: 2.2,
  },
} satisfies Readonly<Record<MeleeStyleId, MeleeBehavior>>;

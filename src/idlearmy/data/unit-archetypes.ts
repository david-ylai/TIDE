import { mountedRoutingTrial } from "../battle/runtime";
import type { UnitCatalog } from "../battle/unit-archetypes";

const {unitProfiles:stats,meleeBehaviors:behaviors,balance:b} = mountedRoutingTrial.rules;
/** Current 140% playtest parameters, NOT approved production balance or growth. */
export const playtestUnitCatalog: UnitCatalog = {
  swordsman:{id:"swordsman",status:"provisional",stats:stats.infantry,weapon:"short",weight:"pending-design",behavior:behaviors!.sword},
  shield:{id:"shield",status:"provisional",stats:stats.infantry,weapon:"short",weight:"pending-design",behavior:behaviors!.shield},
  spearman:{id:"spearman",status:"provisional",stats:stats.spearman,weapon:"reach",weight:"pending-design",behavior:behaviors!.pike,
    braceDot:b.pikeFrontalDot,braceDistance:b.pikeStopDistance},
  archer:{id:"archer",status:"provisional",stats:stats.archer,weapon:"bow",weight:"pending-design",projectileSpeed:b.projectileSpeed},
  cavalry:{id:"cavalry",status:"provisional",stats:stats.cavalry,weapon:"mounted",weight:"pending-design",
    charge:{runup:b.chargeRunup,damageMultiplier:b.chargeMultiplier,knockback:b.chargeKnockback}},
};

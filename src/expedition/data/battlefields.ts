export type { BattlefieldGeometry } from "../../battle-core/domain";
import type { BattlefieldGeometry } from "../../battle-core/domain";
export const battlefields = {
  legacy: {
    width: 960,
    height: 1120,
    frontY: 650,
    friendlyOriginY: 590,
    enemyFrontY: 485,
    maxZoom: 1.75,
  },
  expedition: {
    width: 1700,
    height: 1500,
    frontY: 1000,
    friendlyOriginY: 940,
    enemyFrontY: 650,
    maxZoom: 2.4,
  },
} satisfies Record<string, BattlefieldGeometry>;

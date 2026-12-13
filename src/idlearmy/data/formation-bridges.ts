import { normalFormationGeometry } from "../battle/formation-geometry";
import { mountedRoutingTrial, snapshotBattleConfiguration } from "../battle/runtime";

export const bridgeWidths = [1, 2, 3, 4] as const;
export type BridgeWidth = typeof bridgeWidths[number];
export const bridgeRulesVersion = "v4-engagement-formation-bridges-1";

const { rules, limits } = mountedRoutingTrial;
const maxRadius = Math.max(...Object.values(rules.unitProfiles).map(unit => unit.radius));
const maxMembers = Math.max(...Object.values(limits.tiers).map(tier => tier.soldierLimit)) + 1;
const fullWidth = normalFormationGeometry(maxMembers, maxRadius).width;
// Include a physical-radius margin on each side, rounding once per lane.
export const bridgeLaneWidth = Math.ceil((fullWidth + 2 * Math.ceil(maxRadius)) / 10) * 10;

const [west, east] = rules.terrains.bridge.obstacles;
const worldWidth = rules.maps.legacy.width;
export function bridgeClearance(lanes: BridgeWidth) {
  const width = bridgeLaneWidth * lanes;
  const center = worldWidth / 2;
  return { width, left: center - width / 2, right: center + width / 2, north: west.y, south: west.y + west.height };
}

export const formationBridgeConfigurations = bridgeWidths.map(lanes => {
  const { left, right } = bridgeClearance(lanes);
  return snapshotBattleConfiguration({
    ...mountedRoutingTrial,
    version: `prototype-v42-formation-bridge-${lanes}-140`,
    rulesVersion: bridgeRulesVersion,
    rules: { ...rules, terrains: { ...rules.terrains, bridge: {
      ...rules.terrains.bridge,
      effect: `有效通行淨寬：${lanes} 個方陣`,
      obstacles: [{ ...west, width: left - west.x }, { ...east, x: right, width: worldWidth - right }],
    } } },
  });
});

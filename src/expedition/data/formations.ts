import { expeditionBalance as B } from "./balance";
import type { FormationDefinition, FormationId } from "../model";

export const formations: Readonly<Record<FormationId, FormationDefinition>> = {
  standard: {
    id: "standard",
    name: "標準陣型",
    shortName: "標準",
    widthRatio: 0.55,
    columns: B.squadColumns,
    columnSpacing: B.slotSpacing,
    rowSpacing: B.slotSpacing,
    squadRowSpacing: B.squadSpacingY,
    order: ["infantry", "spearman", "cavalry", "archer"],
    zones: {
      infantry: "front",
      spearman: "second",
      archer: "rear",
      cavalry: "wings",
    },
    hero: {
      warrior: { initialY: 75, escortY: B.heroFrontOffset },
      ranger: { initialY: 160, escortY: B.heroRearOffset },
      mage: { initialY: 160, escortY: B.heroRearOffset },
    },
  },
  shieldWall: {
    id: "shieldWall",
    name: "盾牆陣型",
    shortName: "盾牆",
    widthRatio: 0.45,
    columns: 4,
    columnSpacing: 15,
    rowSpacing: 15,
    squadRowSpacing: 66,
    order: ["infantry", "spearman", "cavalry", "archer"],
    zones: {
      spearman: "second",
      infantry: "front",
      archer: "rear",
      cavalry: "wings",
    },
    hero: {
      warrior: { initialY: 100, escortY: 28 },
      ranger: { initialY: 170, escortY: 95 },
      mage: { initialY: 180, escortY: 105 },
    },
  },
  archerGuard: {
    id: "archerGuard",
    name: "弓兵保護陣型",
    shortName: "護弓",
    widthRatio: 0.6,
    columns: 4,
    columnSpacing: 15,
    rowSpacing: 15,
    squadRowSpacing: 66,
    order: ["spearman", "infantry", "cavalry", "archer"],
    zones: {
      spearman: "front",
      infantry: "wings",
      archer: "rear",
      cavalry: "wings",
    },
    hero: {
      warrior: { initialY: 110, escortY: 38 },
      ranger: { initialY: 175, escortY: 100 },
      mage: { initialY: 185, escortY: 110 },
    },
  },
};

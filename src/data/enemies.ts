import type { TroopData } from "../app/game-types";

export const enemies: TroopData[] = [
  {
    id: "swordsman",
    name: "普通敵兵",
    description: "基礎敵軍步兵。",
    baseHp: 30,
    attack: 6,
    defense: 1,
    attackInterval: 1.2,
    range: 18,
    moveSpeed: 42,
    frontage: 1,
    morale: 0.9,
    recruitmentCost: 0,
    spriteId: "enemy-rabble",
    counters: [],
    tags: ["assault"]
  },
  {
    id: "phalanx",
    name: "重甲敵兵",
    description: "慢速高生命敵軍。",
    baseHp: 92,
    attack: 8,
    defense: 5,
    attackInterval: 1.45,
    range: 22,
    moveSpeed: 32,
    frontage: 1.2,
    morale: 1.1,
    recruitmentCost: 0,
    spriteId: "enemy-heavy",
    counters: [],
    tags: ["frontline"]
  },
  {
    id: "archer",
    name: "遠程敵兵",
    description: "後排遠程敵軍。",
    baseHp: 28,
    attack: 5,
    defense: 1,
    attackInterval: 1.25,
    range: 145,
    moveSpeed: 38,
    frontage: 0.8,
    morale: 0.95,
    recruitmentCost: 0,
    spriteId: "enemy-archer",
    counters: [],
    tags: ["ranged"]
  }
];

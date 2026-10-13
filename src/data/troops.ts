import type { TroopData } from "../app/game-types";

export const troops: TroopData[] = [
  {
    id: "swordsman",
    name: "刀兵",
    description: "低成本突擊步兵，適合快速擴軍形成兵海。",
    baseHp: 36,
    attack: 7,
    defense: 2,
    attackInterval: 1.15,
    range: 18,
    moveSpeed: 48,
    frontage: 1,
    morale: 1,
    recruitmentCost: 10,
    spriteId: "swordsman",
    counters: [],
    tags: ["assault"]
  },
  {
    id: "phalanx",
    name: "槍盾兵",
    description: "高生命前排，適合卡住狹道與保護後排。",
    baseHp: 72,
    attack: 5,
    defense: 6,
    attackInterval: 1.35,
    range: 24,
    moveSpeed: 38,
    frontage: 1.2,
    morale: 1.15,
    recruitmentCost: 25,
    spriteId: "phalanx",
    counters: ["cavalry"],
    tags: ["frontline"]
  },
  {
    id: "archer",
    name: "弓箭手",
    description: "低生命遠程輸出，依賴前排保護。",
    baseHp: 26,
    attack: 6,
    defense: 1,
    attackInterval: 1.2,
    range: 175,
    moveSpeed: 46,
    frontage: 0.8,
    morale: 0.95,
    recruitmentCost: 20,
    spriteId: "archer",
    counters: ["slow"],
    tags: ["ranged"]
  }
];

import type {
  BattleSetup,
  Deployment,
  UnitKind,
} from "../src/expedition/model";

const mix = (count: number): Deployment[] =>
  ["infantry", "spearman", "archer", "cavalry"].map((kind) => ({
    kind: kind as UnitKind,
    count: count / 4,
  }));
export const aiScenarios: {
  id: number;
  name: string;
  allies: Deployment[];
  enemies: Deployment[];
  terrain: BattleSetup["terrain"];
}[] = [
  {
    id: 1,
    name: "50 infantry vs 50 infantry",
    allies: [{ kind: "infantry", count: 50 }],
    enemies: [{ kind: "infantry", count: 50 }],
    terrain: "plains",
  },
  {
    id: 2,
    name: "200 infantry vs 200 infantry",
    allies: [{ kind: "infantry", count: 200 }],
    enemies: [{ kind: "infantry", count: 200 }],
    terrain: "plains",
  },
  {
    id: 3,
    name: "100 pikes vs 100 infantry",
    allies: [{ kind: "spearman", count: 100 }],
    enemies: [{ kind: "infantry", count: 100 }],
    terrain: "plains",
  },
  {
    id: 4,
    name: "100 archers and 100 infantry vs 200 infantry",
    allies: [
      { kind: "infantry", count: 100 },
      { kind: "archer", count: 100 },
    ],
    enemies: [{ kind: "infantry", count: 200 }],
    terrain: "plains",
  },
  {
    id: 5,
    name: "100 cavalry and 100 infantry vs line and archers",
    allies: [
      { kind: "infantry", count: 100 },
      { kind: "cavalry", count: 100 },
    ],
    enemies: [
      { kind: "infantry", count: 100 },
      { kind: "archer", count: 100 },
    ],
    terrain: "plains",
  },
  {
    id: 6,
    name: "400 vs 400 mixed",
    allies: mix(400),
    enemies: mix(400),
    terrain: "plains",
  },
  {
    id: 7,
    name: "800 vs 800 mixed",
    allies: mix(800),
    enemies: mix(800),
    terrain: "plains",
  },
  {
    id: 8,
    name: "400 vs 400 mixed narrow bridge",
    allies: mix(400),
    enemies: mix(400),
    terrain: "bridge",
  },
];
export function aiSetup(scenario: (typeof aiScenarios)[number]): BattleSetup {
  let id = 0;
  return {
    roster: scenario.allies.flatMap((g) =>
      Array.from({ length: g.count }, () => ({
        id: id++,
        kind: g.kind,
        wounded: false,
      })),
    ),
    enemies: scenario.enemies,
    hero: "warrior",
    terrain: scenario.terrain,
    formation: "standard",
    seed: 505,
    enemyScale: 1,
    bonuses: { health: 0, damage: 0, income: 0 },
    runUpgrades: {},
  };
}

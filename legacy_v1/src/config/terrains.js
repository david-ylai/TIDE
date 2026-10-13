window.TerrainConfig = {
  plains: {
    label: "Plains",
    description: "Open field. Units spread out easily, making swordsmen and archers reliable.",
    baseColor: "#50643e",
    bounds: { x1: 80, x2: 1200, y1: 58, y2: 660 },
    pass: null,
    swamp: null,
    highGround: null,
    cover: null,
    splitLanes: null
  },
  narrow: {
    label: "Narrow Pass",
    description: "A center corridor creates a real choke. Shields can hold while archers fire behind.",
    baseColor: "#505347",
    bounds: { x1: 105, x2: 1175, y1: 58, y2: 660 },
    pass: { x1: 500, x2: 780, y1: 208, y2: 548, steer: 3.8 },
    swamp: null,
    highGround: null,
    cover: null,
    splitLanes: null
  },
  swamp: {
    label: "Swamp",
    description: "Muddy center slows movement. Ranged units get more time to shoot.",
    baseColor: "#3e5a48",
    bounds: { x1: 80, x2: 1200, y1: 58, y2: 660 },
    pass: null,
    swamp: { x1: 210, x2: 1070, y1: 242, y2: 510, speedMult: 0.43 },
    highGround: null,
    cover: null,
    splitLanes: null
  },
  swampPass: {
    label: "Swamp Narrow Pass",
    description: "Mud and a bridge combine. Shields stall enemies while arrows punish slow movement.",
    baseColor: "#435345",
    bounds: { x1: 90, x2: 1190, y1: 58, y2: 660 },
    pass: { x1: 510, x2: 770, y1: 216, y2: 548, steer: 4.0 },
    swamp: { x1: 260, x2: 1020, y1: 248, y2: 520, speedMult: 0.46 },
    highGround: null,
    cover: null,
    splitLanes: null
  },
  forest: {
    label: "Forest / Cover",
    description: "Cover limits archer range. Melee and hero upgrades matter more.",
    baseColor: "#334f3b",
    bounds: { x1: 80, x2: 1200, y1: 58, y2: 660 },
    pass: null,
    swamp: null,
    highGround: null,
    cover: { x1: 120, x2: 1160, y1: 145, y2: 500, archerRangeMult: 0.68 },
    splitLanes: null
  },
  highlands: {
    label: "High Ground",
    description: "High ground boosts friendly archer range while units fight over open ridges.",
    baseColor: "#4c5c42",
    bounds: { x1: 80, x2: 1200, y1: 58, y2: 660 },
    pass: null,
    swamp: null,
    highGround: { x1: 180, x2: 1100, y1: 385, y2: 590, archerRangeMult: 1.28 },
    cover: null,
    splitLanes: null
  },
  splitForest: {
    label: "Split Forest Paths",
    description: "Two lanes divide the battlefield. Frontline placement matters.",
    baseColor: "#354a37",
    bounds: { x1: 80, x2: 1200, y1: 58, y2: 660 },
    pass: null,
    swamp: null,
    highGround: { x1: 205, x2: 1075, y1: 438, y2: 595, archerRangeMult: 1.16 },
    cover: { x1: 140, x2: 1140, y1: 130, y2: 420, archerRangeMult: 0.75 },
    splitLanes: { leftX: 390, rightX: 890, y1: 180, y2: 540, steer: 2.8 }
  }
};

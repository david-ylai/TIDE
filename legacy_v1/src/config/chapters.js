window.ChapterConfig = [
  {
    chapterId: "grassland",
    chapterName: "Grassland Frontier",
    theme: "Basic combat, mass melee, and front/back line fundamentals.",
    description: "The first chapter teaches hero attacks, recruitment, soldier roles, and why archers need a front line.",
    mainTerrain: "Plains and simple narrow passes",
    mainEnemies: "Rabble and a few raiders",
    tacticConcept: "Build a front line before investing too heavily in fragile damage dealers.",
    levels: ["1-1", "1-2", "1-3", "1-4", "1-5"]
  },
  {
    chapterId: "swamp",
    chapterName: "Swamp Ruins",
    theme: "Terrain slow, ranged attrition, and delayed front lines.",
    description: "Mud changes unit value: shields buy time, archers punish slow targets, and raiders threaten the back line.",
    mainTerrain: "Swamp and narrow bridges",
    mainEnemies: "Armored brutes, raiders, and bog shamans",
    tacticConcept: "Use terrain delay to turn shield soldiers into time for ranged damage.",
    levels: ["2-1", "2-2", "2-3", "2-4", "2-5"]
  },
  {
    chapterId: "forest",
    chapterName: "Forest Highlands",
    theme: "Cover, high ground, split paths, and mixed enemy lines.",
    description: "Forest cover limits archers, high ground rewards good positioning, and split lanes stress the whole formation.",
    mainTerrain: "Forest cover, high ground, and split paths",
    mainEnemies: "Ambushers, bowmen, and mixed formations",
    tacticConcept: "Adjust upgrades and recruitment to the terrain instead of forcing one army plan.",
    levels: ["3-1", "3-2", "3-3", "3-4", "3-5"]
  }
];

window.LevelConfig = [
  {
    levelId: "1-1",
    chapterId: "grassland",
    levelName: "Hero Trial",
    terrainId: "plains",
    enemyPreview: "A few weak rabble.",
    tacticalHint: "Learn your hero attack pattern. This fight is tuned so the hero usually exits above half health.",
    rewardGold: 38,
    isBossLevel: false,
    firstHeroOnly: true,
    enemyWaves: [
      { type: "rabble", count: 3, area: "topCenter", hpMult: 0.68, damageMult: 0.42 },
      { type: "rabble", count: 2, area: "topWide", hpMult: 0.7, damageMult: 0.42 }
    ]
  },
  {
    levelId: "1-2",
    chapterId: "grassland",
    levelName: "Open Field Skirmish",
    terrainId: "plains",
    enemyPreview: "Rabble spread across an open plain.",
    tacticalHint: "Recruit cheap swordsmen to see how mass melee fills the field.",
    rewardGold: 42,
    isBossLevel: false,
    enemyWaves: [
      { type: "rabble", count: 10, area: "topWide" },
      { type: "raider", count: 2, area: "topFlanks", hpMult: 0.85 }
    ]
  },
  {
    levelId: "1-3",
    chapterId: "grassland",
    levelName: "Front And Back",
    terrainId: "plains",
    enemyPreview: "More rabble with a few faster enemies.",
    tacticalHint: "Add archers, but keep swordsmen or shields ahead of them.",
    rewardGold: 46,
    isBossLevel: false,
    enemyWaves: [
      { type: "rabble", count: 12, area: "topWide" },
      { type: "raider", count: 3, area: "topFlanks" }
    ]
  },
  {
    levelId: "1-4",
    chapterId: "grassland",
    levelName: "Narrow Entrance",
    terrainId: "narrow",
    enemyPreview: "Rabble and raiders entering through a tight middle lane.",
    tacticalHint: "Spear Shield soldiers can hold the choke while archers shoot safely behind.",
    rewardGold: 50,
    isBossLevel: false,
    enemyWaves: [
      { type: "rabble", count: 12, area: "passTop" },
      { type: "raider", count: 4, area: "topWide" }
    ]
  },
  {
    levelId: "1-5",
    chapterId: "grassland",
    levelName: "Grassland Beast",
    terrainId: "plains",
    enemyPreview: "Boss: Grassland Beast plus a supporting rabble pack.",
    tacticalHint: "The boss knocks back the front line. Keep enough front bodies alive while back-line damage works.",
    rewardGold: 72,
    isBossLevel: true,
    enemyWaves: [
      { type: "grassBeast", count: 1, area: "topCenter" },
      { type: "rabble", count: 12, area: "topWide" },
      { type: "raider", count: 3, area: "topFlanks" }
    ]
  },
  {
    levelId: "2-1",
    chapterId: "swamp",
    levelName: "First Swamp",
    terrainId: "swamp",
    enemyPreview: "Rabble and raiders across the mud.",
    tacticalHint: "The swamp slows both sides. Archers can fire longer before contact.",
    rewardGold: 54,
    isBossLevel: false,
    enemyWaves: [
      { type: "rabble", count: 14, area: "topWide" },
      { type: "raider", count: 4, area: "topFlanks" }
    ]
  },
  {
    levelId: "2-2",
    chapterId: "swamp",
    levelName: "Armored Advance",
    terrainId: "swamp",
    enemyPreview: "Armored brutes with rabble support.",
    tacticalHint: "Pure swordsmen struggle against armor. Upgrade damage or add archers behind shields.",
    rewardGold: 58,
    isBossLevel: false,
    enemyWaves: [
      { type: "brute", count: 4, area: "topCenter" },
      { type: "rabble", count: 12, area: "topWide" }
    ]
  },
  {
    levelId: "2-3",
    chapterId: "swamp",
    levelName: "Fast Raid",
    terrainId: "swamp",
    enemyPreview: "Fast raiders try to reach your archers.",
    tacticalHint: "Keep a wide enough front line. Raiders prefer exposed back-line units.",
    rewardGold: 62,
    isBossLevel: false,
    enemyWaves: [
      { type: "raider", count: 10, area: "topFlanks" },
      { type: "rabble", count: 10, area: "topWide" }
    ]
  },
  {
    levelId: "2-4",
    chapterId: "swamp",
    levelName: "Mud Bridge",
    terrainId: "swampPass",
    enemyPreview: "Lots of rabble plus armored brutes in a muddy bridge.",
    tacticalHint: "Spear Shield soldiers can block the bridge while archers exploit mud slow.",
    rewardGold: 68,
    isBossLevel: false,
    enemyWaves: [
      { type: "rabble", count: 18, area: "passTop" },
      { type: "brute", count: 4, area: "passTop" },
      { type: "shaman", count: 1, area: "topCenter" }
    ]
  },
  {
    levelId: "2-5",
    chapterId: "swamp",
    levelName: "Swamp Troll",
    terrainId: "swamp",
    enemyPreview: "Boss: slow high-health troll that summons small enemies.",
    tacticalHint: "Drag the fight out with shields and let ranged units drain the troll.",
    rewardGold: 92,
    isBossLevel: true,
    enemyWaves: [
      { type: "swampTroll", count: 1, area: "topCenter" },
      { type: "brute", count: 3, area: "topWide" },
      { type: "shaman", count: 2, area: "topFlanks" }
    ],
    bossSummons: [
      { hpPct: 0.7, type: "rabble", count: 5, area: "topFlanks" },
      { hpPct: 0.38, type: "raider", count: 4, area: "topFlanks" }
    ]
  },
  {
    levelId: "3-1",
    chapterId: "forest",
    levelName: "Forest Entrance",
    terrainId: "forest",
    enemyPreview: "Ambushers and rabble in cover.",
    tacticalHint: "Forest cover reduces archer range. Melee and hero damage become more important.",
    rewardGold: 66,
    isBossLevel: false,
    enemyWaves: [
      { type: "ambusher", count: 6, area: "topFlanks" },
      { type: "rabble", count: 14, area: "topWide" }
    ]
  },
  {
    levelId: "3-2",
    chapterId: "forest",
    levelName: "Highland Archers",
    terrainId: "highlands",
    enemyPreview: "Enemy bowmen with melee guards.",
    tacticalHint: "Friendly archers standing on high ground gain range. Protect them long enough to use it.",
    rewardGold: 72,
    isBossLevel: false,
    enemyWaves: [
      { type: "bowman", count: 6, area: "topCenter" },
      { type: "rabble", count: 12, area: "topWide" },
      { type: "brute", count: 2, area: "topCenter" }
    ]
  },
  {
    levelId: "3-3",
    chapterId: "forest",
    levelName: "Two-Lane Ambush",
    terrainId: "splitForest",
    enemyPreview: "Enemies split across two routes.",
    tacticalHint: "A single narrow front can leak enemies. Use enough shields or swordsmen to cover both lanes.",
    rewardGold: 78,
    isBossLevel: false,
    enemyWaves: [
      { type: "ambusher", count: 8, area: "leftLane" },
      { type: "raider", count: 6, area: "rightLane" },
      { type: "rabble", count: 10, area: "topWide" }
    ]
  },
  {
    levelId: "3-4",
    chapterId: "forest",
    levelName: "Enemy Backline",
    terrainId: "forest",
    enemyPreview: "Enemy bowmen protected by brutes.",
    tacticalHint: "Break the front line or use hero upgrades to reach enemy archers.",
    rewardGold: 84,
    isBossLevel: false,
    enemyWaves: [
      { type: "brute", count: 5, area: "topCenter" },
      { type: "bowman", count: 8, area: "backline" },
      { type: "ambusher", count: 4, area: "topFlanks" }
    ]
  },
  {
    levelId: "3-5",
    chapterId: "forest",
    levelName: "Forest Warden",
    terrainId: "splitForest",
    enemyPreview: "Boss: Forest Warden with ambush summons and enemy bowmen.",
    tacticalHint: "Expect front-line pressure and back-line threats. Balance shields, melee bodies, and hero upgrades.",
    rewardGold: 120,
    isBossLevel: true,
    enemyWaves: [
      { type: "forestWarden", count: 1, area: "topCenter" },
      { type: "bowman", count: 6, area: "backline" },
      { type: "brute", count: 4, area: "topWide" }
    ],
    bossSummons: [
      { hpPct: 0.72, type: "ambusher", count: 6, area: "leftLane" },
      { hpPct: 0.44, type: "ambusher", count: 6, area: "rightLane" }
    ]
  }
];

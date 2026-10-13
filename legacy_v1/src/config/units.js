window.UnitConfig = {
  swordsman: {
    label: "Swordsman",
    short: "S",
    role: "Fast cheap melee",
    color: "#74c7ff",
    cost: 11,
    hp: 34,
    damage: 10,
    range: 18,
    attackRate: 0.58,
    speed: 52,
    radius: 6,
    detectRange: 170,
    knockback: 7,
    formation: "front",
    icon: "sword"
  },
  phalanx: {
    label: "Spear Shield",
    short: "P",
    role: "Slow heavy front line",
    color: "#93d18b",
    cost: 22,
    hp: 105,
    damage: 7,
    range: 31,
    attackRate: 0.96,
    speed: 45,
    radius: 8,
    detectRange: 155,
    knockback: 5,
    damageReduction: 0.14,
    formation: "front",
    icon: "shield"
  },
  archer: {
    label: "Archer",
    short: "A",
    role: "Fragile ranged back line",
    color: "#f1c55b",
    cost: 18,
    hp: 27,
    damage: 8,
    range: 148,
    attackRate: 0.96,
    speed: 62,
    radius: 6,
    detectRange: 215,
    knockback: 3,
    projectile: true,
    formation: "back",
    icon: "bow"
  },
  spearman: {
    label: "Spearman",
    future: true,
    role: "Reserved expansion: longer melee reach"
  },
  supportBanner: {
    label: "Support Banner",
    future: true,
    role: "Reserved expansion: formation aura"
  }
};

window.RecruitConfig = {
  swordsman: { cost: 11 },
  phalanx: { cost: 22 },
  archer: { cost: 18 }
};

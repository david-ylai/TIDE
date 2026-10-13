window.UpgradeConfig = {
  soldierUpgrades: [
    { id: "swordDamage", label: "Swordsman Damage", xpCost: 34, text: "Swordsman damage +20%.", apply: state => { state.soldierMods.swordsman.damage *= 1.2; } },
    { id: "swordHp", label: "Swordsman Health", xpCost: 32, text: "Swordsman health +22%.", apply: state => { state.soldierMods.swordsman.hp *= 1.22; } },
    { id: "phalanxHp", label: "Shield Health", xpCost: 42, text: "Spear Shield health +24%.", apply: state => { state.soldierMods.phalanx.hp *= 1.24; } },
    { id: "phalanxBlock", label: "Shield Block", xpCost: 45, text: "Spear Shield damage taken -8%.", apply: state => { state.soldierMods.phalanx.damageTaken *= 0.92; } },
    { id: "archerRange", label: "Archer Range", xpCost: 38, text: "Archer range +16%.", apply: state => { state.soldierMods.archer.range *= 1.16; } },
    { id: "archerSpeed", label: "Archer Fire Rate", xpCost: 40, text: "Archer attack interval -14%.", apply: state => { state.soldierMods.archer.attackRate *= 0.86; } }
  ],
  heroUpgrades: [
    { id: "heroHp", label: "Hero Health", xpCost: 45, text: "Hero max health +22%.", apply: state => { state.heroMods.hp *= 1.22; state.heroHealthBoostPending = true; } },
    { id: "heroDamage", label: "Hero Damage", xpCost: 48, text: "Hero damage +20%.", apply: state => { state.heroMods.damage *= 1.2; } },
    { id: "heroRange", label: "Hero Reach", xpCost: 42, text: "Hero attack range +12%.", apply: state => { state.heroMods.range *= 1.12; } },
    { id: "warriorSkill", hero: "warrior", label: "Wider Cleave", xpCost: 55, text: "Warrior slash radius +18%.", apply: state => { state.heroMods.skill *= 1.18; } },
    { id: "archerPierce", hero: "archer", label: "Piercing Arrow", xpCost: 52, text: "Archer Hero arrows pierce one extra enemy.", apply: state => { state.heroMods.pierce += 1; } },
    { id: "archerSkill", hero: "archer", label: "Multi Shot", xpCost: 58, text: "Archer Hero fires an extra arrow.", apply: state => { state.heroMods.extraShots += 1; } },
    { id: "mageSkill", hero: "mage", label: "Larger Blast", xpCost: 55, text: "Mage blast radius +20%.", apply: state => { state.heroMods.skill *= 1.2; } }
  ]
};

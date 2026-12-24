import type { UnitVisualDefinition } from "../rendering/unit-visual-definition";

const expeditionLods: UnitVisualDefinition["lods"] = {
  0: { sprite: { player: null, enemy: null }, procedural: { scale: 0.8, lineWidth: 1.4, showShadow: true } },
  1: { sprite: { player: null, enemy: null }, procedural: { scale: 0.9, lineWidth: 1.3, showShadow: true } },
  2: { sprite: { player: null, enemy: null }, procedural: { scale: 1.1, lineWidth: 1.2, showShadow: false } },
  3: { sprite: { player: null, enemy: null }, procedural: { scale: 1.3, lineWidth: 1.1, showShadow: false } },
  4: { sprite: { player: null, enemy: null }, procedural: { scale: 1.5, lineWidth: 1, showShadow: false } },
};

// V3 uses the same asset boundary as V2. Each entry can independently replace any LOD.
export const expeditionUnitVisuals: readonly UnitVisualDefinition[] = [
  { troopTypeId: "infantry", troopTypeIndex: 0, silhouette: "infantry", displayWidth: 24, displayHeight: 24,
    supportedStates: ["idle", "walk", "attack", "hit", "death"], lods: structuredClone(expeditionLods),
    palettes: { player: { body: "#438bdd", trim: "#294d84", weapon: "#eff3df", shield: "#81c9f4", hit: "#ffffff" },
      enemy: { body: "#e78479", trim: "#633b3c", weapon: "#f2e6da", shield: "#c89b91", hit: "#ffffff" } } },
  { troopTypeId: "spearman", troopTypeIndex: 1, silhouette: "phalanx", displayWidth: 26, displayHeight: 30,
    supportedStates: ["idle", "walk", "attack", "hit", "death"], lods: structuredClone(expeditionLods),
    palettes: { player: { body: "#54a6cd", trim: "#34557a", weapon: "#fff9d8", shield: "#96d5ee", hit: "#ffffff" },
      enemy: { body: "#dfa0a0", trim: "#673c3a", weapon: "#f5ded8", shield: "#ae6565", hit: "#ffffff" } } },
  { troopTypeId: "archer", troopTypeIndex: 2, silhouette: "archer", displayWidth: 24, displayHeight: 24,
    supportedStates: ["idle", "walk", "attack", "hit", "death"], lods: structuredClone(expeditionLods),
    palettes: { player: { body: "#39b29a", trim: "#2c6456", weapon: "#eed5a4", shield: "#9ee3ba", hit: "#ffffff" },
      enemy: { body: "#f7b18d", trim: "#693b32", weapon: "#f0dab5", shield: "#ad6762", hit: "#ffffff" } } },
  { troopTypeId: "cavalry", troopTypeIndex: 3, silhouette: "cavalry", displayWidth: 32, displayHeight: 36,
    supportedStates: ["idle", "walk", "attack", "hit", "death"], lods: structuredClone(expeditionLods),
    palettes: { player: { body: "#4779d9", trim: "#b79477", weapon: "#f5e9c5", shield: "#a1c8fa", hit: "#ffffff" },
      enemy: { body: "#f1a299", trim: "#81554d", weapon: "#f8dbc9", shield: "#b76b60", hit: "#ffffff" } } },
];

export const expeditionHeroVisuals: readonly UnitVisualDefinition[] = [
  { ...expeditionUnitVisuals[0], troopTypeId: "warrior", lods: structuredClone(expeditionLods) },
  { ...expeditionUnitVisuals[2], troopTypeId: "ranger", lods: structuredClone(expeditionLods) },
  { ...expeditionUnitVisuals[2], troopTypeId: "mage", silhouette: "mage", lods: structuredClone(expeditionLods),
    palettes: { player: { body: "#bbbce8", trim: "#4c536a", weapon: "#d9d8ed", shield: "#b1eced", hit: "#ffffff" },
      enemy: { body: "#dba5b0", trim: "#68444f", weapon: "#f0d6e0", shield: "#eabcca", hit: "#ffffff" } } },
];

export const unitVisuals: readonly UnitVisualDefinition[] = [
  {
    troopTypeId: "swordsman",
    troopTypeIndex: 0,
    silhouette: "swordsman",
    supportedStates: ["idle", "walk", "attack", "hit", "death"],
    palettes: {
      player: { body: "#e7d36d", trim: "#876d2a", weapon: "#f4f5ea", shield: "#aeb7b8", hit: "#ffffff" },
      enemy: { body: "#df6d63", trim: "#762f2d", weapon: "#f4e6df", shield: "#9d7772", hit: "#ffffff" }
    },
    lods: {
      0: { sprite: { player: null, enemy: null }, procedural: { scale: 1, lineWidth: 1.4, showShadow: true } },
      1: { sprite: { player: null, enemy: null }, procedural: { scale: 0.92, lineWidth: 1.25, showShadow: true } },
      2: { sprite: { player: null, enemy: null }, procedural: { scale: 0.82, lineWidth: 1, showShadow: false } },
      3: { sprite: { player: null, enemy: null }, procedural: { scale: 0.72, lineWidth: 1, showShadow: false } },
      4: { sprite: { player: null, enemy: null }, procedural: { scale: 0.62, lineWidth: 1, showShadow: false } }
    }
  },
  {
    troopTypeId: "phalanx",
    troopTypeIndex: 1,
    silhouette: "phalanx",
    supportedStates: ["idle", "walk", "attack", "hit", "death"],
    palettes: {
      player: { body: "#dfe8d4", trim: "#607a67", weapon: "#f0eee1", shield: "#87a49b", hit: "#ffffff" },
      enemy: { body: "#c65858", trim: "#6f282a", weapon: "#eaded6", shield: "#8f4a49", hit: "#ffffff" }
    },
    lods: {
      0: { sprite: { player: null, enemy: null }, procedural: { scale: 1.08, lineWidth: 1.55, showShadow: true } },
      1: { sprite: { player: null, enemy: null }, procedural: { scale: 1, lineWidth: 1.35, showShadow: true } },
      2: { sprite: { player: null, enemy: null }, procedural: { scale: 0.88, lineWidth: 1, showShadow: false } },
      3: { sprite: { player: null, enemy: null }, procedural: { scale: 0.78, lineWidth: 1, showShadow: false } },
      4: { sprite: { player: null, enemy: null }, procedural: { scale: 0.68, lineWidth: 1, showShadow: false } }
    }
  },
  {
    troopTypeId: "archer",
    troopTypeIndex: 2,
    silhouette: "archer",
    supportedStates: ["idle", "walk", "attack", "hit", "death"],
    palettes: {
      player: { body: "#9edcff", trim: "#315e78", weapon: "#f0d49a", shield: "#7797a4", hit: "#ffffff" },
      enemy: { body: "#f58f55", trim: "#743d25", weapon: "#f0d2a5", shield: "#a86446", hit: "#ffffff" }
    },
    lods: {
      0: { sprite: { player: null, enemy: null }, procedural: { scale: 0.96, lineWidth: 1.35, showShadow: true } },
      1: { sprite: { player: null, enemy: null }, procedural: { scale: 0.9, lineWidth: 1.2, showShadow: true } },
      2: { sprite: { player: null, enemy: null }, procedural: { scale: 0.8, lineWidth: 1, showShadow: false } },
      3: { sprite: { player: null, enemy: null }, procedural: { scale: 0.7, lineWidth: 1, showShadow: false } },
      4: { sprite: { player: null, enemy: null }, procedural: { scale: 0.6, lineWidth: 1, showShadow: false } }
    }
  }
] as const;

// V4.3 trial only. STEP23/24 V02 baked sprites, separate from legacy definitions.
export const t1TrialArt = {
  shield:    { template: 0, id: "infantry", width: 40, anchor: .678 },
  swordsman: { template: 0, id: "swordsman", width: 51, anchor: .639 },
  spearman:  { template: 1, id: "spearman", width: 63, anchor: .612 },
  archer:    { template: 2, id: "archer", width: 51, anchor: .639 },
  cavalry:   { template: 3, id: "cavalry", width: 56, anchor: .676 },
} as const;

export function trialVisuals(role: "officer" | "soldier"): UnitVisualDefinition[] {
  return (Object.keys(t1TrialArt) as (keyof typeof t1TrialArt)[]).map(kind => {
    const art = t1TrialArt[kind];
    const lods = structuredClone(expeditionLods);
    const cell = kind === "cavalry" ? 88 : 72;
    const clip = (row: number, fps: number, loop = false) => ({ row, startFrame: 0, frameCount: 12, fps, loop });
    const sheet = (side: string) => ({
      kind: "sprite-sheet" as const,
      src: import.meta.env.BASE_URL + "idlearmy/t1/" + kind + "/" + side + "-" + role + ".webp",
      frameWidth: cell, frameHeight: cell, anchorX: .5, anchorY: art.anchor,
      animations: {
        idle: clip(0, 6, true), walk: clip(1, kind === "cavalry" ? 18 : 16, true),
        attack: clip(2, 12), hit: clip(3, 36), death: clip(4, 10),
      },
    });
    lods[0].sprite = { player: sheet("blue"), enemy: sheet("red") };
    return { ...expeditionUnitVisuals[art.template], troopTypeId: art.id, lods };
  });
}

// Army-management concept illustration only; never used by the battle renderer.
// The official T1 battle sprites continue to use trialVisuals/SpriteAtlas.
export const armyManagementConcept={
  portraits:import.meta.env.BASE_URL+"idlearmy/army-ui/portraits.webp",
  officers:import.meta.env.BASE_URL+"idlearmy/army-ui/officers.webp",
  camp:import.meta.env.BASE_URL+"idlearmy/army-ui/camp.webp",
  order:["shield","swordsman","spearman","archer","cavalry"] as const,
};

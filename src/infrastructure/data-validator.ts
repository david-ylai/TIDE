import { heroes } from "../data/heroes";
import { troops } from "../data/troops";
import { enemies } from "../data/enemies";
import { terrains } from "../data/terrains";
import { stages, chapters } from "../data/stages";
import { lodBands } from "../data/lod-settings";
import { unitVisuals } from "../data/unit-visuals";
import { UNIT_ANIMATION_STATES, UNIT_LOD_LEVELS } from "../rendering/unit-visual-definition";

export interface ValidationError {
  file: string;
  id: string;
  field: string;
  value: unknown;
  expected: string;
}

export function validateData(): ValidationError[] {
  const errors: ValidationError[] = [];
  unique("src/data/heroes.ts", heroes.map(item => item.id), errors);
  unique("src/data/troops.ts", troops.map(item => item.id), errors);
  unique("src/data/terrains.ts", terrains.map(item => item.id), errors);
  unique("src/data/stages.ts", stages.map(item => item.id), errors);
  unique("src/data/unit-visuals.ts", unitVisuals.map(item => item.troopTypeId), errors);
  if (stages.length !== 15) errors.push(err("src/data/stages.ts", "stages", "length", stages.length, "15 關"));
  for (const troop of [...troops, ...enemies]) {
    if (troop.recruitmentCost < 0) errors.push(err("src/data/troops.ts", troop.id, "recruitmentCost", troop.recruitmentCost, ">= 0"));
    if (troop.attackInterval <= 0) errors.push(err("src/data/troops.ts", troop.id, "attackInterval", troop.attackInterval, "> 0"));
    if (troop.moveSpeed < 0) errors.push(err("src/data/troops.ts", troop.id, "moveSpeed", troop.moveSpeed, ">= 0"));
  }
  for (const hero of heroes) {
    if (hero.hp <= 0) errors.push(err("src/data/heroes.ts", hero.id, "hp", hero.hp, "> 0"));
    if (hero.attack <= 0) errors.push(err("src/data/heroes.ts", hero.id, "attack", hero.attack, "> 0"));
    if (hero.activeSkill.cooldown <= 0) errors.push(err("src/data/heroes.ts", hero.id, "activeSkill.cooldown", hero.activeSkill.cooldown, "> 0"));
    if (hero.activeSkill.effect !== "frontline-guard" && hero.activeSkill.power <= 0) {
      errors.push(err("src/data/heroes.ts", hero.id, "activeSkill.power", hero.activeSkill.power, "> 0 for damage skills"));
    }
  }
  for (const stage of stages) {
    if (!chapters.some(chapter => chapter.id === stage.chapterId)) errors.push(err("src/data/stages.ts", stage.id, "chapterId", stage.chapterId, "存在的 chapter id"));
    if (!terrains.some(terrain => terrain.id === stage.terrainId)) errors.push(err("src/data/stages.ts", stage.id, "terrainId", stage.terrainId, "存在的 terrain id"));
    if (stage.enemyGroups.some(group => group.count <= 0)) errors.push(err("src/data/stages.ts", stage.id, "enemyGroups.count", stage.enemyGroups, "> 0"));
  }
  for (let i = 1; i < lodBands.length; i += 1) {
    if (lodBands[i].minVisible <= lodBands[i - 1].maxVisible) errors.push(err("src/data/lod-settings.ts", String(lodBands[i].id), "minVisible", lodBands[i].minVisible, "大於前一級 maxVisible"));
  }
  for (const troop of troops) {
    if (!unitVisuals.some(visual => visual.troopTypeId === troop.id)) errors.push(err("src/data/unit-visuals.ts", troop.id, "troopTypeId", null, "每個兵種都有視覺定義"));
  }
  for (const visual of unitVisuals) {
    if (!troops.some(troop => troop.id === visual.troopTypeId)) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, "troopTypeId", visual.troopTypeId, "存在的兵種 id"));
    for (const state of UNIT_ANIMATION_STATES) {
      if (!visual.supportedStates.includes(state)) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, "supportedStates", visual.supportedStates, `包含 ${state}`));
    }
    for (const lod of UNIT_LOD_LEVELS) {
      const lodDefinition = visual.lods[lod];
      if (!lodDefinition) {
        errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}`, lodDefinition, "存在"));
        continue;
      }
      if (lodDefinition.procedural.scale <= 0) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.procedural.scale`, lodDefinition.procedural.scale, "> 0"));
      for (const side of ["player", "enemy"] as const) {
        const sprite = lodDefinition.sprite[side];
        if (!sprite) continue;
        if (!sprite.src.trim()) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.sprite.${side}.src`, sprite.src, "非空路徑"));
        if (sprite.frameWidth <= 0) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.sprite.${side}.frameWidth`, sprite.frameWidth, "> 0"));
        if (sprite.frameHeight <= 0) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.sprite.${side}.frameHeight`, sprite.frameHeight, "> 0"));
        if (sprite.anchorX < 0 || sprite.anchorX > 1) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.sprite.${side}.anchorX`, sprite.anchorX, "0 到 1"));
        if (sprite.anchorY < 0 || sprite.anchorY > 1) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.sprite.${side}.anchorY`, sprite.anchorY, "0 到 1"));
        for (const state of UNIT_ANIMATION_STATES) {
          const animation = sprite.animations[state];
          if (!animation || animation.frameCount <= 0 || animation.fps <= 0) errors.push(err("src/data/unit-visuals.ts", visual.troopTypeId, `lods.${lod}.sprite.${side}.animations.${state}`, animation, "frameCount 與 fps > 0"));
        }
      }
    }
  }
  return errors;
}

function unique(file: string, ids: string[], errors: ValidationError[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) errors.push(err(file, id, "id", id, "唯一"));
    seen.add(id);
  }
}

function err(file: string, id: string, field: string, value: unknown, expected: string): ValidationError {
  return { file, id, field, value, expected };
}

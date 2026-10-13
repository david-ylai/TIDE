import type { StageData, TroopTypeId } from "../../app/game-types";
import { chapters } from "../../data/stages";
import { terrains } from "../../data/terrains";
import { troops } from "../../data/troops";

export function renderStageSummary(stage: StageData, mode: "full" | "compact" = "full"): string {
  const chapter = chapters.find(item => item.id === stage.chapterId);
  const terrain = terrains.find(item => item.id === stage.terrainId);
  return `
    <section class="stage-summary ${mode}">
      <div class="stage-kicker"><span>${chapter?.name ?? stage.chapterId}</span>${stage.boss ? "<b>首領戰</b>" : `<b>${stage.id}</b>`}</div>
      <h2>${stage.name}</h2>
      <div class="intel-chips"><span class="terrain-chip">${terrainIcon(stage.terrainId)} ${terrain?.name ?? stage.terrainId}</span><span>建議兵力 ${stage.recommendedPower}</span></div>
      ${mode === "compact" ? "" : `
        <div class="intel-block"><b>敵軍預告</b><div class="enemy-preview-list">${stage.enemyGroups.map(group => `<span>${troopIcon(group.troopTypeId)} ${troopName(group.troopTypeId)} <strong>${amountLabel(group.count)}</strong></span>`).join("")}</div></div>
        <div class="intel-block tactic"><b>戰術提示</b><p>${stage.tutorialHints.slice(0, 2).join(" ")}</p></div>
      `}
    </section>
  `;
}

export function troopIcon(id: TroopTypeId): string {
  if (id === "phalanx") return "▣";
  if (id === "archer") return "➶";
  return "†";
}

function troopName(id: TroopTypeId): string {
  return troops.find(item => item.id === id)?.name ?? id;
}

function amountLabel(count: number): string {
  if (count >= 120) return "大量";
  if (count >= 60) return "中量";
  if (count >= 25) return "少量";
  return count <= 5 ? "精英" : "小隊";
}

function terrainIcon(id: string): string {
  if (id.includes("swamp")) return "≈";
  if (id.includes("forest") || id.includes("Forest")) return "♠";
  if (id.includes("high")) return "▲";
  if (id.includes("narrow") || id.includes("Pass")) return "║";
  return "◇";
}

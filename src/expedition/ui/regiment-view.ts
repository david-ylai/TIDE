import { regimentRules as R } from "../data/regiments";
import { troops } from "../data/balance";
import {
  freeSlot,
  regimentById,
  unlockedSlots,
  regimentPurchase,
} from "../campaign/regiments";
import { unitKinds, type RunState } from "../model";
import { regimentLevels } from "../data/regiment-levels";
import { formations } from "../data/formations";
import { boardLayout } from "./board-layout";

export const regimentSelectors = {
  drag: "[data-regiment-drag]",
  slot: "[data-board-slot]",
  board: "[data-regiment-board]",
  portrait: "[data-leader-portrait]",
  deployment: ".tf-deployment",
  feedback: ".tf-regiment-cell.dragging, .tf-regiment-cell.drop-target",
};
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
export const regimentStars = (level: number) =>
  "★".repeat(Math.max(1, Math.min(3, level)));
const portrait = (id: string) =>
  `<canvas data-leader-portrait="${id}" width="192" height="192" aria-label="兵團領隊"></canvas>`;

export function regimentBoard(
  run: RunState,
  selected?: string,
  wing = "all",
  cellSize: number = boardLayout.defaultCell,
  emptySlot?: number,
): string {
  const unlocked = new Set(unlockedSlots(run));
  return `<section class="tf-deployment" data-board-wing="${wing}" style="--board-cell:${cellSize}px">
    <header><strong><i data-lucide="flag"></i>軍陣部署</strong>
      <label class="tf-formation-choice"><i data-lucide="shield"></i><select data-formation-choice aria-label="陣型">${Object.values(
        formations,
      )
        .map(
          (f) =>
            `<option value="${f.id}" ${f.id === run.selectedFormation ? "selected" : ""}>${f.shortName}</option>`,
        )
        .join("")}</select></label>
      <div class="tf-board-tools" role="group" aria-label="棋盤視野">${[
        ["out", "zoom-out", "縮小棋盤"],
        ["reset", "crosshair", "重設棋盤視野"],
        ["in", "zoom-in", "放大棋盤"],
      ]
        .map(
          ([direction, symbol, label]) =>
            `<button type="button" data-action="board-zoom" data-direction="${direction}" aria-label="${label}" title="${label}" ${(direction === "out" && cellSize <= boardLayout.minCell) || (direction === "in" && cellSize >= boardLayout.maxCell) ? "disabled" : ""}><i data-lucide="${symbol}"></i></button>`,
        )
        .join("")}</div>
    </header>
    <div class="tf-board-wings" role="group" aria-label="佈陣區域"><span><i data-lucide="chevrons-up"></i>敵軍方向</span>${["all", "left", "right"].map((w) => `<button type="button" data-action="board-wing" data-wing="${w}" aria-pressed="${wing === w}">${w === "all" ? "全陣" : w === "left" ? "左翼" : "右翼"}</button>`).join("")}</div>
    <div class="tf-board-scroll" data-regiment-board tabindex="0" aria-label="軍陣棋盤，可平移檢視"><div class="tf-regiment-board" role="grid" aria-rowcount="5" aria-colcount="10" aria-label="5排10列兵團佈陣">
    ${Array.from({ length: 50 }, (_, slot) => {
      const g = run.regiments!.find((r) => r.slotIndex === slot),
        open = unlocked.has(slot);
      return `<article role="gridcell" aria-rowindex="${Math.floor(slot / 10) + 1}" aria-colindex="${(slot % 10) + 1}" data-board-slot="${slot}" data-cell-wing="${slot % 10 < 5 ? "left" : "right"}" class="tf-regiment-cell ${!open ? "locked " : ""}${g ? "occupied " : "empty "}${g && g.regimentId === selected ? "selected" : ""}${!g && open && slot === emptySlot ? " selected-empty" : ""}">
        <button type="button" class="tf-slot-body" data-action="regiment-slot" data-slot="${slot}" ${open ? "" : "disabled"} ${g ? `draggable="true" data-regiment-drag="${g.regimentId}"` : ""} aria-label="格位${slot + 1} ${g ? `${escape(g.name)} ${g.level}星 ${g.memberSoldierIds.length}名士兵` : open ? "空格" : "尚未解鎖"}" aria-pressed="${!!g && g.regimentId === selected}">
        ${g ? `${portrait(g.regimentId)}<strong>${troops[g.kind].name}</strong><span class="tf-regiment-stars" aria-label="${g.level}星">${regimentStars(g.level)}</span><b class="tf-regiment-manpower" aria-label="${g.memberSoldierIds.length}名普通士兵">${g.memberSoldierIds.length}</b>` : `<i data-lucide="${open ? "plus" : "lock-keyhole"}"></i>`}
        </button></article>`;
    }).join("")}</div></div></section>`;
}

export function regimentSelection(run: RunState, selected?: string): string {
  const g = selected ? regimentById(run, selected) : undefined;
  if (!g) return "";
  const quote = regimentPurchase(g),
    rank = regimentLevels[g.level as 1 | 2 | 3];
  return `<section class="tf-unit-command" aria-label="選中兵團操作"><div class="tf-unit-command-title"><strong>${troops[g.kind].name}</strong><span class="tf-regiment-stars">${regimentStars(g.level)}</span></div>
    <button type="button" class="tf-cell-add" data-action="regiment-add" data-regiment="${g.regimentId}" ${!quote.count || run.gold < quote.cost ? "disabled" : ""} title="${quote.count ? (run.gold < quote.cost ? "金幣不足" : "增加普通士兵") : "普通士兵已達50人"}">${quote.count ? `+${quote.count}<span>· ${quote.cost}金</span>` : "滿編"}</button>
    <details class="tf-selected-detail"><summary title="兵團詳情"><i data-lucide="info"></i><span>詳情</span></summary><div><strong>${escape(g.name)}</strong><span>領隊 ${g.level} 星 · ${g.memberSoldierIds.length} 名普通士兵</span><span>軍功 ${g.killCount}${rank.nextLevelKills === null ? " · 已滿星" : ` / 下級 ${rank.nextLevelKills} 殺`}</span><span>生命 +${Math.round(rank.hpBonus * 100)}% · 傷害 +${Math.round(rank.damageBonus * 100)}%</span></div></details>
    <button type="button" data-action="regiment-sell" data-regiment="${g.regimentId}" class="tf-sell" title="出售兵團，退還${Math.floor(g.investedGold * R.refundRate)}金幣"><i data-lucide="coins"></i>出售</button>
  </section>`;
}

export function regimentPanel(run: RunState, selected?: string): string {
  const free = freeSlot(run) !== undefined;
  return `<header class="tf-drawer-heading"><strong><i data-lucide="users"></i>軍團名冊</strong><button type="button" data-action="shop-toggle" aria-label="關閉名冊" title="關閉名冊"><i data-lucide="x"></i></button></header>
    <div class="tf-drawer-scroll"><div class="tf-owned-regiments">${run.regiments!.map((g) => `<button type="button" data-action="regiment-focus" data-regiment="${g.regimentId}" class="${g.regimentId === selected ? "selected" : ""}" aria-label="選取${escape(g.name)}">${portrait(g.regimentId)}<span>${troops[g.kind].name}<small class="tf-regiment-stars">${regimentStars(g.level)}</small></span><b>${g.memberSoldierIds.length}</b></button>`).join("")}</div>
    <h3 class="tf-catalog-title"><i data-lucide="flag"></i>招募新兵團</h3><div class="tf-regiment-catalog">${unitKinds
      .map((kind) => {
        const cost = troops[kind].cost * R.initialMembers;
        return `<article class="tf-unit-row"><canvas data-unit-icon="${kind}" data-tier="1" width="64" height="64"></canvas><div><strong>${troops[kind].name}</strong><small>10兵＋領隊</small></div><button type="button" data-action="regiment-buy" data-kind="${kind}" ${!free || run.gold < cost ? "disabled" : ""} aria-label="購買${troops[kind].name}兵團，${cost}金幣" title="${!free ? "沒有可部署空格" : run.gold < cost ? "金幣不足" : "購買兵團"}"><i data-lucide="plus"></i>${cost}<i data-lucide="coins"></i></button></article>`;
      })
      .join("")}</div></div>`;
}

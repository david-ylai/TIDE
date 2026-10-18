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

export const regimentSelectors = {
  drag: "[data-regiment-drag]",
  slot: "[data-board-slot]",
  board: "[data-regiment-board]",
};
const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
const icon = (kind: string, tier = 1) =>
  '<canvas data-unit-icon="' +
  kind +
  '" data-tier="' +
  tier +
  '" width="64" height="64"></canvas>';

export function regimentBoard(
  run: RunState,
  selected?: string,
  wing = "left",
): string {
  const unlocked = new Set(unlockedSlots(run));
  return (
    '<section class="tf-deployment" data-board-wing="' +
    wing +
    '"><header><strong>戰前佈陣</strong><label class="tf-formation-choice"><i data-lucide="shield"></i><select data-formation-choice aria-label="陣型">' +
    Object.values(formations)
      .map(
        (f) =>
          '<option value="' +
          f.id +
          '" ' +
          (f.id === run.selectedFormation ? "selected" : "") +
          ">" +
          f.shortName +
          "</option>",
      )
      .join("") +
    "</select></label></header>" +
    '<div class="tf-board-wings" role="group" aria-label="佈陣區域">' +
    ["left", "right"]
      .map(
        (w) =>
          '<button type="button" data-action="board-wing" data-wing="' +
          w +
          '" aria-pressed="' +
          (wing === w) +
          '">' +
          (w === "left" ? "左翼 · 1–5 欄" : "右翼 · 6–10 欄") +
          "</button>",
      )
      .join("") +
    "</div>" +
    '<div class="tf-board-scroll" data-regiment-board><div class="tf-regiment-board" role="grid" aria-rowcount="5" aria-colcount="10" aria-label="5排10列兵團佈陣">' +
    Array.from({ length: 50 }, (_, slot) => {
      const g = run.regiments!.find((r) => r.slotIndex === slot),
        open = unlocked.has(slot);
      const unlockStage =
        R.unlockCounts.findIndex((n) =>
          R.unlockOrder.slice(0, n).includes(slot as never),
        ) + 1;
      const count = g?.memberSoldierIds.length ?? 0,
        quote = g ? regimentPurchase(g) : undefined;
      const level = g ? regimentLevels[g.level as 1 | 2 | 3] : undefined;
      const progress =
        g && level
          ? level.nextLevelKills === null
            ? 100
            : Math.min(
                100,
                ((g.killCount - level.minimumKills) /
                  (level.nextLevelKills - level.minimumKills)) *
                  100,
              )
          : 0;
      return (
        '<article role="gridcell" aria-rowindex="' +
        (Math.floor(slot / 10) + 1) +
        '" aria-colindex="' +
        ((slot % 10) + 1) +
        '" data-board-slot="' +
        slot +
        '" data-cell-wing="' +
        (slot % 10 < 5 ? "left" : "right") +
        '" class="tf-regiment-cell ' +
        (!open ? "locked " : "") +
        (g?.regimentId === selected ? "selected" : "") +
        '">' +
        (g && quote
          ? '<button type="button" class="tf-cell-add" data-action="regiment-add" data-regiment="' +
            g.regimentId +
            '" ' +
            (!quote.count || run.gold < quote.cost ? "disabled" : "") +
            ' title="' +
            (!quote.count
              ? "已達50人"
              : run.gold < quote.cost
                ? "金幣不足"
                : "本次增加" + quote.count + "人，" + quote.cost + "金幣") +
            '" aria-label="' +
            escape(g.name) +
            "增加" +
            quote.count +
            "人，" +
            quote.cost +
            '金幣">' +
            (quote.count
              ? "+5 人 <small>" + quote.cost + " 金</small>"
              : "已滿編") +
            "</button>"
          : "") +
        '<button type="button" class="tf-slot-body" data-action="regiment-slot" data-slot="' +
        slot +
        '" ' +
        (open ? "" : "disabled") +
        " " +
        (g
          ? 'draggable="true" data-regiment-drag="' + g.regimentId + '"'
          : "") +
        ' aria-label="格位' +
        (slot + 1) +
        (g
          ? " " + escape(g.name) + " Lv." + g.level + " " + count + "人"
          : open
            ? " 空格"
            : " 第" + unlockStage + "關解鎖") +
        '" aria-pressed="' +
        (!!g && g.regimentId === selected) +
        '">' +
        (g
          ? '<em class="tf-card-level">Lv.' +
            g.level +
            "</em>" +
            icon(g.kind, g.level) +
            "<strong>" +
            troops[g.kind].name +
            "</strong><span>" +
            count +
            ' 人</span><progress class="tf-kill-progress" max="100" value="' +
            progress +
            '" aria-label="擊殺經驗進度"></progress>'
          : '<i data-lucide="' +
            (open ? "plus" : "lock-keyhole") +
            '"></i><small>' +
            (open ? "" : "第 " + unlockStage + " 關") +
            "</small>") +
        "</button></article>"
      );
    }).join("") +
    "</div></div></section>"
  );
}

export function regimentPanel(run: RunState, selected?: string): string {
  const g = selected ? regimentById(run, selected) : undefined,
    free = freeSlot(run) !== undefined;
  const detail = g
    ? '<section class="tf-selected-regiment"><div class="tf-selected-heading"><strong>' +
      troops[g.kind].name +
      " · Lv." +
      g.level +
      '</strong><button type="button" data-action="regiment-sell" data-regiment="' +
      g.regimentId +
      '" class="tf-sell">出售 <small>' +
      Math.floor(g.investedGold * R.refundRate) +
      ' 金</small></button></div><details class="tf-regiment-detail"><summary>兵團詳情</summary><div><span>' +
      g.memberSoldierIds.length +
      "/" +
      g.capacity +
      " 人 · " +
      regimentLevels[g.level as 1 | 2 | 3].equipment +
      "</span><span>" +
      g.killCount +
      " 殺" +
      (g.level === 3
        ? " · 已滿級"
        : " / 下級 " +
          regimentLevels[g.level as 1 | 2].nextLevelKills +
          " 殺") +
      "</span><span>生命 +" +
      Math.round(regimentLevels[g.level as 1 | 2 | 3].hpBonus * 100) +
      "% · 傷害 +" +
      Math.round(regimentLevels[g.level as 1 | 2 | 3].damageBonus * 100) +
      "%</span><span>傷兵 " +
      run.roster.filter((s) => s.regimentId === g.regimentId && s.wounded)
        .length +
      " 人</span></div></details></section>"
    : "";
  return (
    '<div class="tf-shop-heading"><i data-lucide="users"></i><strong>招募兵團</strong></div><div class="tf-regiment-shop tf-scroll">' +
    '<div class="tf-regiment-catalog">' +
    unitKinds
      .map((kind) => {
        const cost = troops[kind].cost * R.initialMembers,
          disabled = !free || run.gold < cost;
        return (
          '<article class="tf-unit-row">' +
          icon(kind) +
          "<div><strong>" +
          troops[kind].name +
          "</strong><small>" +
          R.initialMembers +
          " 人 · " +
          cost +
          ' 金</small></div><button type="button" data-action="regiment-buy" data-kind="' +
          kind +
          '" ' +
          (disabled ? "disabled" : "") +
          ' aria-label="購買' +
          troops[kind].name +
          "兵團，" +
          cost +
          '金幣" title="' +
          (!free
            ? "沒有已解鎖空格"
            : run.gold < cost
              ? "金幣不足"
              : "購買兵團") +
          '"><i data-lucide="plus"></i><span>購買</span></button></article>'
        );
      })
      .join("") +
    "</div>" +
    detail +
    "</div>"
  );
}

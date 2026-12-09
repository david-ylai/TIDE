import type { ViewModel } from "./view";
import {
  regimentBoard,
  regimentPanel,
  regimentSelection,
} from "./regiment-view";
import { routeStage } from "../campaign/routes";
import { terrains } from "../data/terrains";
import { highlands } from "../data/highlands";
import { heroes } from "../data/balance";
import { formations } from "../data/formations";
import { feedbackButtons } from "./skill-feedback";
import { campaignMapView, routePanel } from "./campaign-map-view";

const icon = (name: string) =>
  `<i data-lucide="${name}" aria-hidden="true"></i>`;
export function immersiveScreen(vm: ViewModel): string | null {
  if (vm.screen === "preparation" && vm.progress.run?.regiments)
    return deploymentScreen(vm);
  if (vm.screen === "battle") return battlefieldScreen(vm);
  if (vm.screen === "map" && vm.progress.run?.route) return campaignScreen(vm);
  return null;
}
export function campaignScreen(vm: ViewModel): string {
  const run = vm.progress.run!;
  return `<main class="tf-game tf-immersive" data-screen="map"><header class="tf-map-hud"><div><i data-lucide="map"></i><strong>軍團遠征<small>戰役地圖 · ${run.route!.visitedNodeIds.length} / 15</small></strong></div><span><i data-lucide="coins"></i>${run.gold}</span><span><i data-lucide="users"></i>${run.roster.length + run.regiments!.length}</span></header><section class="tf-battle"><div class="tf-canvas-wrap"><canvas data-battle-canvas aria-hidden="true"></canvas>${campaignMapView(run, vm.selectedRoute)}<div class="tf-toast" data-toast role="status"></div></div></section>${routePanel(run, vm.selectedRoute)}${vm.warning ? `<div class="tf-warning" role="alert">${vm.warning}</div>` : ""}</main>`;
}
export function battlefieldScreen(vm: ViewModel): string {
  const run = vm.progress.run,
    stage = run ? routeStage(run) : null,
    hero = heroes[run?.hero ?? vm.hero];
  return `<main class="tf-game tf-immersive" data-screen="battle">
    <section class="tf-battle"><div class="tf-canvas-wrap"><canvas data-battle-canvas aria-label="軍團戰場"></canvas><div class="tf-toast" data-toast role="status"></div><div class="tf-skill-result" data-bind="skill-result" aria-live="polite"></div></div></section>
    <header class="tf-war-hud"><div class="tf-war-stage">${icon("flag")}<strong>${stage?.name ?? "軍團演練"}<small>第 ${stage?.id ?? 1} 關</small></strong></div>
      <div class="tf-war-forces"><span class="friendly">${icon("shield")}<b data-bind="friendly">0</b></span><i class="tf-war-divider">／</i><span class="enemy">${icon("swords")}<b data-bind="enemy">0</b></span></div>
      <div class="tf-war-controls"><span data-bind="clock">00:00</span><button type="button" data-action="speed" title="切換 1 / 2 / 4 倍速" aria-label="切換戰鬥速度">${icon("fast-forward")}<b data-bind="speed">1×</b></button><button type="button" data-action="pause" title="暫停或繼續" aria-label="暫停或繼續">${icon("pause")}<span class="tf-sr-only" data-bind="pause">暫停</span></button></div>
    </header>
    <div class="tf-war-tools"><div class="tf-camera-tools"><button type="button" data-action="camera-in" title="放大戰場" aria-label="放大戰場">${icon("zoom-in")}</button><button type="button" data-action="camera-out" title="縮小戰場" aria-label="縮小戰場">${icon("zoom-out")}</button><button type="button" data-action="camera-reset" title="自動戰場全覽" aria-label="自動戰場全覽">${icon("maximize")}</button></div><details class="tf-war-settings"><summary title="戰鬥顯示設定" aria-label="戰鬥顯示設定">${icon("settings")}</summary>${feedbackButtons()}</details></div>
    <div class="tf-hero-dock"><div class="tf-hero-vitals"><canvas data-unit-icon="${run?.hero ?? vm.hero}" width="64" height="64"></canvas><div><span data-bind="health-text">統帥</span><progress data-bind="health" max="100" value="100" aria-label="英雄血量"></progress></div></div>
      <label class="tf-formation-choice" title="軍團陣型">${icon("shield")}<select data-formation-choice aria-label="陣型">${Object.values(
        formations,
      )
        .map(
          (f) =>
            `<option value="${f.id}" ${f.id === (run?.selectedFormation ?? "standard") ? "selected" : ""}>${f.shortName}</option>`,
        )
        .join("")}</select></label>
      <button type="button" data-action="skill" data-bind="skill-button" class="tf-primary tf-skill" title="${hero.skill}">${icon("sparkles")}<span>${hero.skill}</span><b data-bind="skill-cooldown">就緒</b></button>
    </div></main>`;
}
export function deploymentScreen(vm: ViewModel): string {
  const run = vm.progress.run!,
    stage = routeStage(run);
  const terrain = stage.highlandId
    ? highlands[stage.highlandId].name
    : terrains[stage.terrain].name;
  return `<main class="tf-game tf-immersive" data-screen="preparation" data-shop-open="${!!vm.shopOpen}">
    <header class="tf-hud"><div class="tf-hud-stage">${icon("flag")}<strong>${stage.name}<small>第 ${stage.id} 關 · ${stage.chapter}</small></strong></div><div class="tf-resources"><span class="tf-badge gold">${icon("coins")}<b data-bind="gold">${run.gold}</b></span><span class="tf-badge">${icon("users")}<b data-bind="army">${run.roster.length + run.regiments!.length}</b></span></div><button type="button" data-action="retire" aria-label="結束本次遠征" title="結束本次遠征">${icon("home")}</button></header>
    <section class="tf-battle"><div class="tf-canvas-wrap"><canvas data-battle-canvas aria-hidden="true"></canvas>
      ${regimentBoard(run, vm.selectedRegiment, vm.boardWing, vm.boardCellSize, vm.selectedEmptySlot)}
      ${regimentSelection(run, vm.selectedRegiment)}
      <div class="tf-toast" data-toast role="status"></div></div></section>
    <footer class="tf-prep-footer"><button type="button" class="tf-roster-toggle" data-action="shop-toggle" aria-expanded="${!!vm.shopOpen}">${icon("users")}名冊／招募</button><span class="tf-terrain-label">${icon("mountain")}${terrain}</span><button type="button" data-action="fight" class="tf-primary" ${run.regiments!.length ? "" : "disabled"}>${icon("swords")}開始戰鬥</button></footer>
    ${vm.shopOpen ? `<button type="button" class="tf-drawer-backdrop" data-action="shop-toggle" aria-label="關閉名冊"></button><aside class="tf-army-drawer" aria-label="兵團名冊與招募">${regimentPanel(run, vm.selectedRegiment)}</aside>` : ""}
    ${vm.warning ? `<div class="tf-warning" role="alert">${vm.warning}</div>` : ""}</main>`;
}

import {
  createIcons,
  Coins,
  Flag,
  Shield,
  Swords,
  BowArrow,
  Heart,
  Play,
  Pause,
  FastForward,
  Sparkles,
  ChevronRight,
  Mountain,
  Plus,
  Home,
  Users,
  Crown,
  Crosshair,
  MoveUp,
  Check,
  Tent,
  Activity,
  Volume2,
  Hash,
  LockKeyhole,
  ZoomIn,
  ZoomOut,
  X,
  Info,
  ChevronsUp,
  Maximize,
  Settings,
  Map,
} from "lucide";
import { immersiveScreen } from "./immersive-view";
import { decisionResult, decorateDecisionView } from "./decision-view";
import type { DecisionView } from "../trials/decision-campaign";
import { regimentBoard, regimentPanel } from "./regiment-view";
import { regimentSummary } from "./regiment-summary";
import { highlands } from "../data/highlands";
import { campaignMapView, routePanel } from "./campaign-map-view";
import { routeStage } from "../campaign/routes";
import { feedbackButtons } from "./skill-feedback";
import { heroes, troops, expeditionBalance as B } from "../data/balance";
import { metaUpgrades, stages } from "../data/campaign";
import { terrains } from "../data/terrains";
import { formations } from "../data/formations";
import { abilityCards, rewardPanel } from "./run-upgrade-view";
import {
  unitKinds,
  type ExpeditionSave,
  type HeroKind,
  type MetaKey,
  type UnitKind,
  type CavalryReport,
} from "../model";

export type Screen =
  "select" | "preparation" | "battle" | "result" | "reward" | "map" | "meta";
export interface ViewModel {
  trialMode?: boolean;
  trial?: DecisionView | null;
  progress: ExpeditionSave;
  screen: Screen;
  hero: HeroKind;
  tab: "recruit" | "army" | "abilities";
  batch: number;
  warning: string;
  selectedRegiment?: string;
  shopOpen?: boolean;
  boardWing?: string;
  boardCellSize?: number;
  selectedEmptySlot?: number;
  selectedRoute?: string;
  cavalryReport?: Readonly<CavalryReport>;
}
export const selectors = {
  canvas: "[data-battle-canvas]",
  toast: "[data-toast]",
  action: "[data-action]",
  unitIcon: "canvas[data-unit-icon]",
  terrainIcon: "[data-terrain-icon]",
  speedButton: '[data-action="speed"]',
  formationChoice: "[data-formation-choice]",
  bind: (name: string) => `[data-bind="${name}"]`,
};
const troopIcons: Record<UnitKind, string> = {
  infantry: "shield",
  spearman: "move-up",
  archer: "bow-arrow",
  cavalry: "swords",
};
const icon = (name: string) =>
  `<i data-lucide="${name}" aria-hidden="true"></i>`;
const badge = (name: string, value: string, style = "") =>
  `<span class="tf-badge ${style}">${icon(name)}${value}</span>`;
const action = (name: string, label: string, contents: string, extra = "") =>
  `<button type="button" data-action="${name}" aria-label="${label}" ${extra}>${contents}</button>`;

function unitRow(kind: UnitKind, vm: ViewModel): string {
  const definition = troops[kind],
    run = vm.progress.run;
  const count = run?.roster.filter((u) => u.kind === kind).length ?? 0;
  const wounded =
    run?.roster.filter((u) => u.kind === kind && u.wounded).length ?? 0;
  const cost = definition.cost * vm.batch;
  const disabled =
    !run || run.gold < cost || run.roster.length + vm.batch > B.armyCap;
  return `<article class="tf-unit-row" data-kind="${kind}"><canvas data-unit-icon="${kind}" width="64" height="64" aria-label="${definition.name}"></canvas>
    <div><strong>${definition.name}</strong><span>${definition.role}</span><small>軍隊 ${count}${wounded ? ` · 傷兵 ${wounded}` : ""}</small></div>
    ${vm.tab === "recruit" ? action("recruit", `招募${definition.name}${vm.batch}人`, `<b>${icon("plus")}${vm.batch}</b><span>${icon("coins")}${cost}</span>`, `data-kind="${kind}" title="${disabled ? "金幣不足或軍隊已滿" : `招募 ${vm.batch} 人，花費 ${cost} 金幣`}" ${disabled ? "disabled" : ""}`) : `<b class="tf-number">${count}</b>`}</article>`;
}
function selection(vm: ViewModel): string {
  return `<div class="tf-panel-heading"><span class="tf-overline">${icon("crown")}英雄集結</span><h2>選擇你的統帥</h2></div>
    <div class="tf-scroll tf-hero-list">${(Object.keys(heroes) as HeroKind[])
      .map((kind) => {
        const h = heroes[kind];
        return action(
          "hero",
          `選擇${h.name}`,
          `<canvas data-unit-icon="${kind}" width="64" height="64"></canvas><div><strong>${h.name}${vm.hero === kind ? `<em>${icon("check")}已選擇</em>` : ""}</strong><span>${h.description}</span><small>${icon("sparkles")}${h.skill}</small></div>`,
          `data-kind="${kind}" class="tf-hero ${vm.hero === kind ? "selected" : ""}" aria-pressed="${vm.hero === kind}"`,
        );
      })
      .join(
        "",
      )}</div><div class="tf-panel-foot">${action("begin", "開始遠征", `${icon("flag")}開始遠征${icon("chevron-right")}`, 'class="tf-primary"')}</div>`;
}
function preparation(vm: ViewModel): string {
  if (vm.progress.run?.regiments)
    return regimentPanel(vm.progress.run, vm.selectedRegiment);
  return `<div class="tf-command-banner"><canvas data-unit-icon="${vm.hero}" width="64" height="64"></canvas><div><span class="tf-overline">${icon("tent")}遠征營地</span><h2>整備你的軍團</h2><small>${heroes[vm.hero].name}領軍 · ${vm.progress.run?.roster.length ?? 0} 人集結</small></div></div>
    <div class="tf-tabs" role="tablist" aria-label="軍隊管理">${(["recruit", "army", "abilities"] as const).map((tab) => action("tab", tab === "recruit" ? "招募" : tab === "army" ? "軍隊" : "能力", `${icon(tab === "recruit" ? "plus" : tab === "army" ? "users" : "sparkles")}${tab === "recruit" ? "招募" : tab === "army" ? "軍隊" : "能力"}`, `data-tab="${tab}" role="tab" aria-selected="${vm.tab === tab}" class="${vm.tab === tab ? "selected" : ""}"`)).join("")}
      ${vm.tab === "recruit" ? `<span class="tf-batch" aria-label="招募數量">${[1, 10, 50].map((n) => action("batch", `每次${n}人`, `×${n}`, `data-count="${n}" class="${n === vm.batch ? "selected" : ""}" aria-pressed="${n === vm.batch}"`)).join("")}</span>` : ""}</div>
    <div class="tf-scroll tf-roster" role="tabpanel" aria-label="${vm.tab === "recruit" ? "招募士兵" : vm.tab === "army" ? "軍隊名冊" : "遠征能力"}">${vm.tab === "abilities" ? abilityCards(vm.progress.run!) : unitKinds.map((kind) => unitRow(kind, vm)).join("")}</div>
    <div class="tf-panel-foot"><span class="tf-small">${vm.progress.run?.roster.filter((u) => u.wounded).length || 0} 名傷兵半血歸隊</span>${action("fight", "開始戰鬥", `${icon("swords")}開始戰鬥${icon("chevron-right")}`, 'class="tf-primary"')}</div>`;
}
function battleControls(vm: ViewModel): string {
  const hero = heroes[vm.progress.run?.hero ?? vm.hero];
  return `<div class="tf-command-banner"><canvas data-unit-icon="${vm.hero}" width="64" height="64"></canvas><div><span class="tf-overline">${icon("crown")}軍團統帥</span><h2>${hero.name}</h2><small>${hero.skill}</small></div></div>
    <div class="tf-army-status">${unitKinds.map((kind) => `<div><canvas data-unit-icon="${kind}" width="64" height="64"></canvas><span>${troops[kind].name}</span><b data-bind="unit-${kind}">0</b></div>`).join("")}</div>
    <div class="tf-maneuver">${icon("swords")}<div><strong>側翼戰況</strong><span data-bind="raid-status">騎兵整隊中</span><small data-bind="regiment-growth"></small></div></div>
    <div class="tf-scroll tf-active-abilities">${abilityCards(vm.progress.run!)}</div>
    <div class="tf-battle-buttons">${action("skill", hero.skill, `${icon("sparkles")}<span>${hero.skill}</span><b data-bind="skill-cooldown">就緒</b>`, `class="tf-primary tf-skill" data-bind="skill-button" title="${hero.description}"`)}
      <div class="tf-toolbar">${action("pause", "暫停或繼續", `${icon("pause")}<span data-bind="pause">暫停</span>`)}${action("speed", "切換戰鬥速度", `${icon("fast-forward")}<span data-bind="speed">1×</span>`, 'title="切換 1 / 2 / 4 倍速"')}</div>
    </div>`;
}
function resultPanel(vm: ViewModel): string {
  if (vm.trial && vm.progress.run)
    return decisionResult(vm.trial, vm.progress.run);
  const run = vm.progress.run!,
    result = run.result!,
    terminal = run.banked;
  return `<div class="tf-panel-heading"><span class="tf-overline">${terminal ? "遠征結算" : "戰場捷報"}</span><h2>${result.victory ? (terminal ? "遠征凱旋" : "戰鬥勝利") : "遠征結束"}</h2></div>
    <div class="tf-scroll tf-result-content"><dl><div><dt>擊敗敵軍</dt><dd>${result.kills}</dd></div><div><dt>本關傷兵</dt><dd>${result.casualties}</dd></div><div><dt>戰鬥時間</dt><dd>${Math.round(result.seconds)} 秒</dd></div><div><dt>獲得金幣</dt><dd class="tf-gold">+${result.gold}</dd></div>${terminal ? `<div><dt>傳承點數</dt><dd class="tf-mint">+${result.points}</dd></div>` : ""}${vm.cavalryReport ? `<div><dt>助跑完成／有效衝擊</dt><dd>${vm.cavalryReport.runupsCompleted}／${vm.cavalryReport.effectiveImpacts}</dd></div><div><dt>被架槍攔截</dt><dd>${vm.cavalryReport.bracedStops}</dd></div><div><dt>實際命中後排</dt><dd>${vm.cavalryReport.ridersHittingArchers} 名騎兵</dd></div>` : ""}</dl>
      ${regimentSummary(run)}<p>${result.victory && !terminal ? (run.regiments ? "各團陣亡普通士兵的 85% 四捨五入返隊，下場以 50% 血量出戰；生還士兵恢復全血，領隊滿血復活並保留軍功。" : "本關傷兵將於下一關以 50% 血量重新歸隊；生還士兵恢復全血。") : result.reason === "retired" ? "已結束本次遠征。累積的傳承將留給下一支軍團。" : result.reason === "timeout" ? "戰鬥未在時限內結束。本次遠征已結算，傷兵返隊不會恢復遠征。" : result.victory ? "軍團完成全部十五場戰役。傳承將延續到下一次遠征。" : "本次遠征已結束；傷兵返隊不會繼續本趟遠征，可用傳承點數整備下一支軍團。"}</p></div>
    <div class="tf-panel-foot">${action(terminal ? "meta" : "next", terminal ? "軍團傳承" : "選擇軍團能力", `${icon(terminal ? "crown" : "sparkles")}${terminal ? "軍團傳承" : "選擇軍團能力"}`, 'class="tf-primary"')}</div>`;
}
function metaPanel(vm: ViewModel): string {
  const profile = vm.progress.profile;
  return `<div class="tf-panel-heading"><span class="tf-overline">跨遠征成長</span><h2>軍團傳承</h2>${badge("sparkles", `${profile.points} 點傳承`, "mint")}</div>
    <div class="tf-scroll tf-meta-list">${(
      Object.keys(metaUpgrades) as MetaKey[]
    )
      .map((key) => {
        const d = metaUpgrades[key],
          level = profile.upgrades[key],
          cost = d.cost * (level + 1),
          max = level >= d.cap;
        return `<article class="tf-unit-row"><div class="tf-meta-icon">${icon(key === "vitality" ? "heart" : key === "weapons" ? "swords" : "coins")}</div><div><strong>${d.name}</strong><span>${d.effect}</span><small>等級 ${level} / ${d.cap}</small></div>${action("meta-upgrade", `升級${d.name}`, max ? "已滿級" : `${cost} 點`, `data-key="${key}" ${max || profile.points < cost ? "disabled" : ""}`)}</article>`;
      })
      .join(
        "",
      )}</div><div class="tf-panel-foot">${action("new-expedition", "新的遠征", `${icon("flag")}新的遠征`, 'class="tf-primary"')}</div>`;
}
function intelligence(vm: ViewModel): string {
  const run = vm.progress.run,
    stage = vm.trial?.scene ?? (run ? routeStage(run) : stages[0]),
    terrain = stage.highlandId
      ? {
          ...terrains.highland,
          name: highlands[stage.highlandId].name,
          effect: highlands[stage.highlandId].hint,
        }
      : terrains[stage.terrain];
  return `<div class="tf-brand"><span class="tf-crest">${icon("swords")}</span><div><strong>TIDEFRONT</strong><small>軍團遠征</small></div></div>
    <section class="tf-intel-section"><div class="tf-overline">第 ${Math.floor((stage.id - 1) / 5) + 1} 章 · ${stage.chapter}</div>
      <h1><span>${Math.floor((stage.id - 1) / 5) + 1}-${((stage.id - 1) % 5) + 1}</span>${stage.name}</h1>${badge(stage.elite ? "crown" : "flag", stage.elite ? "精銳決戰" : "軍團戰役", stage.elite ? "gold" : "")}
      <div class="tf-stage-progress">${stages.map((s) => `<span class="${s.id < stage.id ? "done" : s.id === stage.id ? "current" : ""}"></span>`).join("")}</div></section>
    <section class="tf-intel-section tf-terrain-intel"><div class="tf-terrain-preview"><canvas data-terrain-icon width="192" height="80" aria-label="${terrain.name}地圖"></canvas><h3>${icon("mountain")}${terrain.name}</h3></div><p>${terrain.effect}</p></section>
    <section class="tf-intel-section"><span class="tf-overline">敵軍情報</span><div class="tf-enemy-list">${stage.enemies.map((e) => `<div>${icon(troopIcons[e.kind])}<span>${troops[e.kind].name}</span><b>${e.count}</b></div>`).join("")}</div></section>
    <section class="tf-intel-section tf-tactic"><span class="tf-overline">${icon("crosshair")}戰術提示</span><p>${stage.hint}</p></section>
    <div class="tf-intel-bottom">${badge("coins", `通關賞金 +${stage.reward}`, "gold")}${vm.screen === "preparation" ? action("retire", "結束本次遠征", `${icon("home")}結束遠征`, 'class="tf-quiet"') : ""}</div>`;
}
export function renderView(
  root: HTMLElement,
  vm: ViewModel,
): HTMLCanvasElement {
  const run = vm.progress.run,
    stage = vm.trial?.scene ?? (run ? routeStage(run) : stages[0]);
  const immersive = immersiveScreen(vm);
  if (immersive) {
    root.innerHTML = immersive;
    decorateView(root, vm);
    return root.querySelector<HTMLCanvasElement>(selectors.canvas)!;
  }
  const panel =
    vm.screen === "select"
      ? selection(vm)
      : vm.screen === "preparation"
        ? preparation(vm)
        : vm.screen === "battle"
          ? battleControls(vm)
          : vm.screen === "result"
            ? resultPanel(vm)
            : vm.screen === "reward"
              ? rewardPanel(run!)
              : vm.screen === "map"
                ? routePanel(run!, vm.selectedRoute)
                : metaPanel(vm);
  root.innerHTML = `<main class="tf-game" data-screen="${vm.screen}" data-shop-open="${vm.shopOpen !== false}"><header class="tf-hud"><div class="tf-hud-stage">${icon("flag")}<strong>${stage.chapter}<small>${stage.id} / 15 · ${stage.name}</small></strong></div>
    <div class="tf-health">${icon("heart")}<span data-bind="health-text">統帥</span><progress data-bind="health" max="100" value="100" aria-label="英雄血量"></progress></div>
    <div class="tf-resources">${badge("coins", `<span class="tf-resource-label">金幣</span><b data-bind="gold">${run?.gold ?? 120}</b>`, "gold")}${badge("users", `<span class="tf-resource-label">軍隊</span><b data-bind="army">${run?.roster.length ?? 40}</b>${run?.regiments ? `<small class="tf-regiment-count"> / ${run.regiments.length}團</small>` : ""}`)}${badge("swords", `<span class="tf-resource-label">敵軍</span><b data-bind="enemy">${stage.enemies.reduce((n, e) => n + e.count, 0)}</b>`, "enemy")}</div></header>
    ${vm.screen === "preparation" && run?.regiments ? "" : `<aside class="tf-intel">${intelligence(vm)}</aside>`}
    <section class="tf-battle"><div class="tf-battle-top"><span>${icon("mountain")}${stage.highlandId ? highlands[stage.highlandId].name : terrains[stage.terrain].name}</span>${
      vm.screen === "preparation" || vm.screen === "battle"
        ? `<label class="tf-formation-choice" title="陣型：接敵前的士兵會逐步換位">${icon("shield")}<select data-formation-choice aria-label="陣型">${Object.values(
            formations,
          )
            .map(
              (f) =>
                `<option value="${f.id}" ${f.id === (run?.selectedFormation ?? "standard") ? "selected" : ""}>${f.shortName}</option>`,
            )
            .join("")}</select></label>`
        : ""
    }<b data-bind="battle-status">${vm.screen === "battle" ? "交戰中" : "集結完畢"}</b>${feedbackButtons()}<span data-bind="clock">00:00</span></div>
      ${vm.screen === "preparation" ? `<div class="tf-mobile-intel"><div>${stage.enemies.map((e) => `<span title="${troops[e.kind].name}">${icon(troopIcons[e.kind])}${e.count}</span>`).join("")}</div><p>${stage.hint}</p></div>` : ""}
      <div class="tf-canvas-wrap"><canvas data-battle-canvas aria-label="軍團戰場"></canvas>${vm.screen === "battle" ? `<div class="tf-camera-tools">${action("camera-in", "放大戰場", icon("zoom-in"), 'title="放大戰場"')}${action("camera-out", "縮小戰場", icon("zoom-out"), 'title="縮小戰場"')}${action("camera-reset", "戰場全覽", icon("maximize"), 'title="戰場全覽"')}</div>` : ""}${vm.screen === "preparation" && run?.regiments ? regimentBoard(run, vm.selectedRegiment, vm.boardWing, vm.boardCellSize, vm.selectedEmptySlot) : vm.screen === "map" ? campaignMapView(run!) : ""}<div class="tf-toast" data-toast role="status"></div><div class="tf-skill-result" data-bind="skill-result" aria-live="polite"></div></div>
      <div class="tf-battle-bottom"><span>${icon("flag")}我方 <b data-bind="friendly">${run?.roster.length ?? 40}</b></span><span>傷兵 <b data-bind="casualties">0</b></span><span data-bind="army-caption">${vm.screen === "battle" ? "前線推進中" : "軍團集結"}</span></div></section>
    <aside class="tf-command">${panel}</aside>${vm.screen === "preparation" && run?.regiments ? `<footer class="tf-prep-footer"><span>${icon("mountain")}${stage.highlandId ? highlands[stage.highlandId].name : terrains[stage.terrain].name}</span>${action("fight", "開始戰鬥", `${icon("swords")}開始戰鬥`, 'class="tf-primary" ' + (!run.regiments.length ? "disabled" : ""))}</footer>` : ""}${vm.warning ? `<div class="tf-warning" role="alert">${vm.warning}</div>` : ""}</main>`;
  decorateView(root, vm);
  return root.querySelector<HTMLCanvasElement>(selectors.canvas)!;
}
function decorateView(root: HTMLElement, vm: ViewModel): void {
  if (vm.trialMode)
    root.querySelector(".tf-game")?.classList.add("tf-decision");
  decorateDecisionView(root, vm.trial, vm.screen, vm.selectedRoute);
  if (vm.screen === "select" && !vm.trialMode)
    root
      .querySelector(".tf-panel-foot")
      ?.insertAdjacentHTML(
        "beforebegin",
        '<a class="trial-suite-link" href="?trial=campaign">三場連續試玩</a>',
      );
  createIcons({
    root,
    icons: {
      Coins,
      Flag,
      Shield,
      Swords,
      BowArrow,
      Heart,
      Play,
      Pause,
      FastForward,
      Sparkles,
      ChevronRight,
      Mountain,
      Plus,
      Home,
      Users,
      Crown,
      Crosshair,
      MoveUp,
      Check,
      Tent,
      Activity,
      Volume2,
      Hash,
      LockKeyhole,
      ZoomIn,
      ZoomOut,
      X,
      Info,
      ChevronsUp,
      Maximize,
      Settings,
      Map,
    },
  });
}

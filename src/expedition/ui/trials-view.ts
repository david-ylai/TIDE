import {
  createIcons,
  Swords,
  Shield,
  BowArrow,
  MoveUp,
  Crown,
  Play,
  Pause,
  RotateCcw,
  FastForward,
  ArrowLeft,
  Sparkles,
  Activity,
  Volume2,
  Hash,
} from "lucide";
import {
  showcaseLoadouts,
  showcaseScenes,
  type ShowcaseLoadout,
} from "../data/showcase-trials";
import { trialBudget } from "../trials/setup";
import { feedbackButtons, skillFeedback, skillSummary } from "./skill-feedback";
import { terrains } from "../data/terrains";
import { battleTrials } from "../data/battle-trials";
import { heroes, troops } from "../data/balance";
import type { Deployment, HeroKind } from "../model";
import type { TrialSession, TrialAction } from "../trials/session";

export const trialSelectors = {
  action: "[data-trial-action]",
  canvas: "[data-trial-canvas]",
  skill: '[data-trial-action="skill"]',
  metrics: "[data-trial-metrics]",
  bind: (name: string) => `[data-trial-bind="${name}"]`,
};
export const trialText = {
  title: "軍團試驗場",
  subtitle: "軍團戰鬥演練",
  isolation: "獨立演練 · 不影響遠征存檔",
  waiting: "選擇一場演練",
  fighting: "交戰中",
  paused: "已暫停",
  victory: "勝利",
  wipe: "軍隊覆滅",
  timeout: "戰鬥逾時",
  retired: "已結束",
};
const icon = (name: string) =>
  `<i data-lucide="${name}" aria-hidden="true"></i>`;
const unitIcons = {
  infantry: "shield",
  spearman: "move-up",
  archer: "bow-arrow",
  cavalry: "swords",
};
const button = (action: string, label: string, contents: string, extra = "") =>
  `<button type="button" data-trial-action="${action}" aria-label="${label}" title="${label}" ${extra}>${contents}</button>`;
const composition = (entries: readonly Deployment[]) =>
  entries
    .map(
      ({ kind, count }) =>
        `<span>${icon(unitIcons[kind])}${troops[kind].name} <b>${count}</b></span>`,
    )
    .join("");

export function readTrialAction(button: HTMLButtonElement): TrialAction | null {
  const action = button.dataset.trialAction;
  if (action === "choose" && ["A", "B", "C"].includes(button.dataset.id ?? ""))
    return { type: "choose", id: button.dataset.id as "A" | "B" | "C" };
  if (
    action === "hero" &&
    ["warrior", "ranger", "mage"].includes(button.dataset.hero ?? "")
  )
    return { type: "hero", hero: button.dataset.hero as HeroKind };
  if (
    action === "loadout" &&
    Object.hasOwn(showcaseLoadouts, button.dataset.loadout ?? "")
  )
    return {
      type: "loadout",
      loadout: button.dataset.loadout as ShowcaseLoadout,
    };
  if (
    action === "pause" ||
    action === "speed" ||
    action === "replay" ||
    action === "menu" ||
    action === "skill"
  )
    return { type: action };
  return null;
}
export function renderTrialView(
  root: HTMLElement,
  session: TrialSession,
): HTMLCanvasElement {
  const trials = session.options.showcase
    ? battleTrials.map((t) => ({
        ...t,
        ...showcaseScenes[t.id],
        friendly: showcaseLoadouts[session.options.loadout ?? "line"].units,
      }))
    : battleTrials;
  const trial = trials.find((t) => t.id === session.options.trialId);
  const hero = heroes[session.options.hero];
  const budget = trialBudget(session.options);
  const terrain = session.engine?.setup.terrain ?? "plains";
  root.innerHTML = `<main class="trial-shell">
    <header class="trial-hud"><div><small>${trialText.subtitle}</small><h1>${trial ? `${trial.id} · ${trial.name}` : trialText.title}</h1></div>
      <div class="trial-hud-status"><span class="trial-chip" data-trial-bind="status"></span><b data-trial-bind="clock">0.00 秒</b>${feedbackButtons(true)}</div>
      <div class="trial-counters"><span class="trial-friendly">我方 <b data-trial-bind="friendly"></b></span><span class="trial-enemy">敵方 <b data-trial-bind="enemy"></b></span></div>
    </header>
    <div class="trial-main"><section class="trial-field" aria-label="戰場"><canvas data-trial-canvas aria-label="每名士兵獨立顯示的戰場"></canvas><div class="tf-skill-result" data-trial-bind="skill-result" aria-live="polite"></div><div class="trial-feedback" data-trial-bind="feedback" role="status"></div></section>
      <aside class="trial-sidebar">
        ${
          trial
            ? `<div class="trial-heading"><small>${terrains[terrain].name} · seed ${session.options.seed}</small><h2>${trial.question}</h2>${budget ? `<small>預算 ${budget.budget} · 花費 ${budget.spent} · 剩餘 ${budget.remaining} · ${budget.soldiers}人</small>` : ""}</div>
          <div class="trial-armies"><strong class="trial-friendly">我方軍團</strong>${composition(trial.friendly)}<strong class="trial-enemy">敵方軍團</strong>${composition(trial.enemies)}</div>
          <div class="trial-hero-status">${icon("crown")}<strong>${hero.name}</strong><progress data-trial-bind="health"></progress><span data-trial-bind="hp"></span></div>
          <div class="trial-result" data-trial-bind="result"></div>
          <details class="trial-diagnostics" open><summary>${icon("activity")} 戰況觀測</summary><div data-trial-metrics></div></details>`
            : `<div class="trial-heading"><small>${trialText.isolation}</small><h2>選擇你的統帥</h2></div>
          <div class="trial-heroes">${(Object.keys(heroes) as HeroKind[]).map((kind) => button("hero", heroes[kind].name, `${icon(kind === "warrior" ? "swords" : kind === "ranger" ? "bow-arrow" : "sparkles")}${heroes[kind].name}`, `data-hero="${kind}" aria-pressed="${kind === session.options.hero}"`)).join("")}</div>
          ${budget ? `<div class="trial-heroes" aria-label="等預算配置">${(Object.keys(showcaseLoadouts) as ShowcaseLoadout[]).map((id) => button("loadout", showcaseLoadouts[id].name, showcaseLoadouts[id].name, `data-loadout="${id}" aria-pressed="${id === session.options.loadout}"`)).join("")}</div><small>預算 ${budget.budget} · 花費 ${budget.spent} · 剩餘 ${budget.remaining} · ${budget.soldiers}人</small>` : `<a class="trial-suite-link" href="?trial=menu&showcase=1">等預算戰術演練</a>`}
          <div class="trial-choices">${trials.map((t) => button("choose", `開始 ${t.id} ${t.name}`, `<b><em>${t.id}</em>${t.name}${icon("play")}</b><span>${t.question}</span><small>我方 ${t.friendly.reduce((n, u) => n + u.count, 0)} · 敵方 ${t.enemies.reduce((n, u) => n + u.count, 0)} · ${session.options.showcase ? terrains[showcaseScenes[t.id].terrain].name : "平原"}</small>`, `data-id="${t.id}"`)).join("")}</div>`
        }
      </aside></div>
    <footer class="trial-controls">${trial ? `${button("menu", "返回場景選擇", `${icon("arrow-left")}<span>場景</span>`)}${button("pause", "暫停或繼續", `${icon("pause")}<span data-trial-bind="pause">暫停</span>`)}${button("speed", "切換 1／2／4 倍速", `${icon("fast-forward")}<span data-trial-bind="speed">1×</span>`)}${button("replay", "重播相同兵力與 seed", `${icon("rotate-ccw")}<span>重播</span>`)}${button("skill", hero.skill, `${icon("sparkles")}<span data-trial-bind="skill">${hero.skill}</span>`, 'class="trial-primary"')}` : `<a href="/">${icon("arrow-left")} 返回遠征</a><span class="trial-chip">${icon("shield")} 平原 · seed ${session.options.seed}</span>`}</footer>
    </main>`;
  createIcons({
    icons: {
      Swords,
      Shield,
      BowArrow,
      MoveUp,
      Crown,
      Play,
      Pause,
      RotateCcw,
      FastForward,
      ArrowLeft,
      Sparkles,
      Activity,
      Volume2,
      Hash,
    },
  });
  return root.querySelector<HTMLCanvasElement>(trialSelectors.canvas)!;
}
export function updateTrialHud(
  root: HTMLElement,
  session: TrialSession,
  feedbackVisible = true,
): void {
  const snapshot = session.snapshot(),
    metrics = snapshot.metrics;
  const set = (key: string, value: string | number) => {
    const element = root.querySelector<HTMLElement>(trialSelectors.bind(key));
    if (element) element.textContent = String(value);
  };
  set(
    "status",
    snapshot.result
      ? trialText[snapshot.result.reason]
      : session.engine
        ? session.paused
          ? trialText.paused
          : trialText.fighting
        : trialText.waiting,
  );
  set("clock", `${(metrics?.durationSeconds ?? 0).toFixed(2)} 秒`);
  const preview = battleTrials[0];
  const enemyPreview = session.options.showcase
    ? showcaseScenes[preview.id].enemies
    : preview.enemies;
  set(
    "friendly",
    snapshot.living?.[0] ??
      trialBudget(session.options)?.soldiers ??
      preview.friendly.reduce((n, u) => n + u.count, 0),
  );
  set(
    "enemy",
    snapshot.living?.[1] ?? enemyPreview.reduce((n, u) => n + u.count, 0),
  );
  set("pause", session.paused ? "繼續" : "暫停");
  set("speed", `${session.clock.speed}×`);
  set(
    "feedback",
    feedbackVisible && session.feedback ? skillFeedback[session.feedback] : "",
  );
  if (snapshot.skills)
    set("skill-result", skillSummary(snapshot.skills, session.options.hero));
  const cooldown = session.engine
    ? Math.max(
        0,
        Math.ceil(session.engine.combat.skillReadyAt - session.engine.time),
      )
    : 0;
  set(
    "skill",
    cooldown ? `${cooldown} 秒` : heroes[session.options.hero].skill,
  );
  if (snapshot.hero) {
    const hp = root.querySelector<HTMLProgressElement>(
      trialSelectors.bind("health"),
    );
    if (hp) {
      hp.max = snapshot.hero.maxHp;
      hp.value = snapshot.hero.hp;
    }
    set("hp", Math.ceil(snapshot.hero.hp));
  }
  for (const action of ["pause", "skill"]) {
    const button = root.querySelector<HTMLButtonElement>(
      `[data-trial-action="${action}"]`,
    );
    if (button) button.disabled = Boolean(snapshot.result);
    if (button && action === "skill")
      button.classList.toggle(
        "tf-not-ready",
        session.paused || cooldown > 0 || !snapshot.hero?.hp,
      );
  }
  if (!metrics) return;
  set(
    "result",
    snapshot.result
      ? `${trialText[snapshot.result.reason]} · 擊殺 ${snapshot.result.kills} · 陣亡 ${snapshot.result.casualties}`
      : "",
  );
  const diagnostics = root.querySelector<HTMLElement>(trialSelectors.metrics);
  if (!diagnostics) return;
  const time = (n: number | null) =>
    n === null ? "尚無樣本" : `${n.toFixed(2)} 秒`;
  diagnostics.innerHTML = `<dl><div><dt>首次有效命中</dt><dd>${time(metrics.firstHitSeconds)}</dd></div><div><dt>最高存活士兵</dt><dd>${metrics.peakLiveSoldiers}</dd></div><div><dt>命中弓兵的騎兵</dt><dd>${metrics.cavalryHittingArchers} 人</dd></div><div><dt>20秒內命中後排</dt><dd>${metrics.cavalryHittingArchersBy20Seconds} 人</dd></div><div><dt>助跑完成／有效衝擊</dt><dd>${metrics.cavalry[0].runupsCompleted}／${metrics.cavalry[0].effectiveImpacts}</dd></div><div><dt>我騎／敵騎被攔截</dt><dd>${metrics.cavalry[0].bracedStops}／${metrics.cavalry[1].bracedStops}</dd></div><div><dt>接敵後方向反轉</dt><dd>${metrics.movementReversals} 次</dd></div><div><dt>空位補入中位數</dt><dd>${time(metrics.gaps.medianSeconds)}</dd></div><div><dt>有效空位／已補入</dt><dd>${metrics.gaps.opened}／${metrics.gaps.filled}</dd></div></dl>
    <table><thead><tr><th>我方</th><th>擊殺</th><th>傷害</th><th>承傷</th></tr></thead><tbody>${metrics.kinds
      .filter((r) => r.team === 0)
      .map(
        (r) =>
          `<tr><th>${r.hero ? heroes[session.options.hero].name : troops[r.kind as keyof typeof troops].name}</th><td>${r.kills}</td><td>${Math.round(r.damage)}</td><td>${Math.round(r.taken)}</td></tr>`,
      )
      .join("")}</tbody></table>`;
}

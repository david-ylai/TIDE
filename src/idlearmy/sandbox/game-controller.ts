import { FixedStepClock } from "../../battle-core/clock";
import type { CreateSandboxRenderer, SandboxRenderer } from "./renderer-port";
import { ScenarioBattle } from "../battle/scenario-battle";
import {
  sandboxScenarios,
  sandboxScenario,
  type SandboxScenario,
} from "../data/sandbox";
import { armsReview, armsReviewPreset, hasArmsComparison, initialManualReview, isBowReview, isFootprintReview, isMountedReview,
  isRoutingReview, manualReview, meleeReview, meleeReviewPreset, reviewPreset,
  type ReviewVersion } from "../data/manual-review";
import { reviewLabels } from "../data/tactics-review";
import { regimentTacticsConfiguration } from "../battle/runtime";
import { parseBattleScenario, type BattleScenario } from "../battle/scenario";
import { describeBattle } from "../battle/diagnostics";
import type { BattleEventCursor } from "../../battle-core/event-window";
import { battleProgram } from "../battle/reproduction";
import { playtestRelease } from "../data/playtest-release";
import { deployments, isPhaseD, type DeploymentKey } from "../data/phase-d-scenes";
import { isUnitReview } from "../data/v43-review";
import { isTacticalReview } from "../data/v43-tactics-review";

const ui = {
  scenario: "[data-scenario]",
  status: "[data-status]",
  play: '[data-action="play"]',
  speed: '[data-action="speed"]',
  buttons: "button[data-action]",
  canvas: "canvas",
  legacy: "[data-legacy-link]",
  diagnostics: "[data-diagnostics]",
  overlay: '[data-action="overlay"]',
  legend: "[data-frontline-legend]",
  comparison: "[data-comparison]",
  deployment: "[data-deployment]",
};

type SandboxAction = "load" | "play" | "speed" | "tick" | "finish" | "officer" | "replay" | "overlay" |
  "rule-latest" | "rule-baseline";

export class SandboxGameController {
  private session: ScenarioBattle;
  private get battle() { return this.session.battle; }
  private readonly renderer: SandboxRenderer;
  private readonly clock: FixedStepClock;
  private playing = false;
  private showOrders = false;
  private fast = false;
  private last?: number;
  private hudTime = -1;
  private readonly initialScenario: BattleScenario;
  private reviewVersion: ReviewVersion;
  private readonly tracks = new Map<number, { x:number; y:number }[]>();
  private frameId = 0;
  private disposed = false;
  private cursor?: BattleEventCursor;
  private debugWasOpen = false;
  private consumerFailure?: string;
  private rendererFailure?: string;
  private readonly click = (event: Event) => {
    const button = (event.target as Element | null)?.closest<HTMLButtonElement>(ui.buttons);
    if (button && !button.disabled) this.dispatch(button.dataset.action as SandboxAction);
  };
  private readonly change = (event: Event) => {
    if (event.target === this.root.querySelector(ui.scenario) || event.target === this.root.querySelector(ui.deployment)) this.dispatch("load");
  };

  constructor(
    private readonly root: HTMLElement, createRenderer: CreateSandboxRenderer,
    initialScenario: BattleScenario = sandboxScenario("contact"),
    private readonly initialPreset: SandboxScenario = "contact",
    private readonly review?: ReturnType<typeof initialManualReview>,
  ) {
    this.initialScenario = parseBattleScenario(initialScenario);
    this.session = new ScenarioBattle(this.initialScenario);
    this.clock = new FixedStepClock(this.battle.hz);
    this.reviewVersion = review?.version ?? "latest";
    const menu = review?.mode === "arms" ? armsReview : review?.mode === "melee" ? meleeReview : manualReview;
    const selected = review?.scene.id ?? initialPreset;
    const option = (id: string, label: string) => `<option value="${id}"${id === selected ? " selected" : ""}>${label}</option>`;
    const options = review?.mode === "arms" ? [...new Set(armsReview.scenes.map(s => s.group))].map(group =>
      `<optgroup label="${group}">${armsReview.scenes.filter(s => s.group === group).map(s => option(s.id, s.label)).join("")}</optgroup>`
    ).join("") : (review ? menu.scenes.map(({ id, label }) => [id, label]) : Object.entries(sandboxScenarios))
      .map(([id, label]) => option(id, label)).join("");
    const versionSwitch = review ? `<div class="ia-rule-switch" data-comparison role="group"
      aria-label="${review.mode === "rejoin" ? "戰鬥規則比較" : "部署比較"}"
      ${review.mode === "arms" && !hasArmsComparison(selected) ? "hidden" : ""}>${(
      ["latest", "baseline"] as const
    ).map(version => `<button type="button" data-action="rule-${version}" aria-pressed="${version === this.reviewVersion}">
      ${menu.versions[version]}</button>`).join("")}</div>` : "";
    const entrySwitch = review?.mode === "arms" ? `<nav aria-label="歷史驗收">
      <a data-review-entry="rejoin" href="?version=4&amp;preset=${reviewPreset("A", "latest")}">步兵</a>
      <a data-review-entry="melee" href="?version=4&amp;preset=${meleeReviewPreset("C1", "latest")}">近戰</a></nav>` :
      review ? '<a data-review-entry="arms" href="?version=4&amp;review=b1">弓騎試玩</a>' : "";
    root.innerHTML = `<main class="ia-sandbox${review ? " ia-review" : ""}"><header><h1>IDLEARMY V4.0</h1>${
      review && playtestRelease ? '<span class="ia-release" data-playtest-version></span>' : ""
    }${
      review ? entrySwitch : '<a data-legacy-link href="?version=3">返回 V3.1</a>'
    }</header>
      <canvas aria-label="測試戰場"></canvas>
      <footer class="ia-footer"><div class="ia-controls"><label>測試場景 <select data-scenario>${options}</select></label>${versionSwitch}
      <label data-deployment-control hidden>布陣 <select data-deployment>${Object.entries(deployments).map(([id,label])=>option(id,label)).join("")}</select></label>
      <div class="ia-primary"><button data-action="play">開始</button>
      <button data-action="speed" aria-label="戰鬥倍速：1×">1×</button>
      <button data-action="load">${review ? "重置" : "載入／重置"}</button></div></div>
      <output data-status></output>
      <div data-frontline-legend class="ia-frontline-legend" hidden>
        <span data-mark="attack">接戰</span><span data-mark="support">長槍支援</span><span data-mark="wait">待命</span>
        <span data-mark="fill">補位</span><span data-mark="wing">側翼</span></div>
      <details data-diagnostics><summary>${review ? "AI 診斷" : "除錯工具"}</summary>
      <div class="ia-debug-actions"><button data-action="overlay" aria-pressed="false">接戰標記</button>${
        review ? "" : '<button data-action="tick">單步</button><button data-action="finish">快進至結算</button>' +
          '<button data-action="officer">擊倒我方士官</button><button data-action="replay">匯出測試紀錄</button>'
      }</div><pre></pre></details></footer></main>`;
    const legacy = this.root.querySelector<HTMLAnchorElement>(ui.legacy);
    const release = this.root.querySelector<HTMLElement>("[data-playtest-version]");
    if (release && playtestRelease) release.textContent = `試玩 ${playtestRelease.playtestVersion}`;
    if (legacy && import.meta.env.VITE_V3_RETURN_URL) legacy.href = import.meta.env.VITE_V3_RETURN_URL;
    this.renderer = createRenderer(this.root.querySelector<HTMLCanvasElement>(ui.canvas)!);
    this.root.addEventListener("click", this.click);
    if (review) this.root.addEventListener("change", this.change);
    this.render();
    this.frameId = requestAnimationFrame(this.frame);
  }

  private dispatch(action: SandboxAction): void {
    if (this.disposed) return;
    if (action === "overlay") {
      this.showOrders = !this.showOrders;
      this.root.querySelector(ui.overlay)?.setAttribute("aria-pressed", String(this.showOrders));
      const legend = this.root.querySelector<HTMLElement>(ui.legend);
      if (legend) legend.hidden = !this.showOrders;
      this.draw();
      return;
    }
    if (action === "replay") {
      const url = URL.createObjectURL(new Blob([JSON.stringify(this.session.replayRecord(), null, 2)], { type: "application/json" }));
      try {
        const download = document.createElement("a");
        download.href = url;
        download.download = "idlearmy-replay.json";
        download.click();
      } finally {
        URL.revokeObjectURL(url);
      }
      return;
    }
    if (action === "load") {
      this.resetScenario();
    } else if (action === "rule-latest" || action === "rule-baseline") {
      const version = action === "rule-latest" ? "latest" : "baseline";
      if (!this.review || version === this.reviewVersion) return;
      this.reviewVersion = version;
      this.resetScenario(this.playing);
    } else if (this.battle.acceptsCommands) {
      if (action === "play") {
        this.playing = !this.playing;
        this.fast = false;
        this.restartClock();
      } else if (action === "speed") {
        this.clock.cycleSpeed();
        this.restartClock();
      } else if (action === "tick") {
        this.playing = this.fast = false;
        this.restartClock();
        this.advanceStep(this.debugOpen);
      } else if (action === "finish") {
        this.restartClock();
        this.playing = this.fast = true;
      } else if (action === "officer") {
        const [army] = this.battle.armies;
        const formation = army.formations[0];
        if (formation)
          this.session.dispatch({ type: "officerDown", armyId: army.id, formationId: formation.progress.id });
      }
    }
    this.render();
  }

  private resetScenario(play = false): void {
    const value = this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value;
    const scene = manualReview.scenes.find(candidate => candidate.id === value) ?? manualReview.scenes[0];
    const melee = meleeReview.scenes.find(candidate => candidate.id === value) ?? meleeReview.scenes[0];
    const arms = armsReview.scenes.find(candidate => candidate.id === value) ?? armsReview.scenes[0];
    if (this.review?.mode==="arms" && !hasArmsComparison(value)) this.reviewVersion="latest";
    const layout = (this.root.querySelector<HTMLSelectElement>(ui.deployment)?.value ?? "screen") as DeploymentKey;
    const preset = this.review?.mode === "arms" && isPhaseD(arms.id) ? `d:${arms.id}:${layout}:${this.reviewVersion}` as const :
      this.review ? this.review.mode === "arms" ? armsReviewPreset(arms.id, this.reviewVersion) : this.review.mode === "melee"
      ? meleeReviewPreset(melee.id, this.reviewVersion) : reviewPreset(scene.id, this.reviewVersion) :
      Object.hasOwn(sandboxScenarios, value) ? value as SandboxScenario : "contact";
    const comparison = this.root.querySelector<HTMLElement>(ui.comparison);
    if (comparison && this.review?.mode === "arms") comparison.hidden = !hasArmsComparison(value);
    const next = new ScenarioBattle(preset === this.initialPreset ? this.initialScenario : sandboxScenario(preset));
    this.session.dispose();
    this.session = next;
    this.tracks.clear();
    this.consumerFailure = undefined;
    this.rendererFailure = undefined;
    this.renderer.resetCamera();
    this.playing = play;
    this.fast = false;
    this.restartClock(true);
  }

  private advanceStep(measure: boolean): boolean {
    try {
      const advanced = this.session.advance(measure);
      if (advanced && this.battle.terrain.highland && this.battle.tick % 5 === 1) {
        for (const u of this.battle.view.store.units) {
          if (u.hp <= 0 || u.kind === "archer") continue;
          const points = this.tracks.get(u.id) ?? [];
          points.push({x:u.x,y:u.y});
          if (points.length > 128) points.shift();
          this.tracks.set(u.id,points);
        }
      }
      return advanced;
    } catch (error) {
      if (!this.battle.fault) throw error;
      this.playing = this.fast = false;
      this.restartClock();
      this.updateStatus();
      return false;
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.root.removeEventListener("click", this.click);
    if (this.review) this.root.removeEventListener("change", this.change);
    this.session.dispose();
    this.renderer.dispose?.();
  }

  private get debugOpen(): boolean {
    return this.root.querySelector<HTMLDetailsElement>(ui.diagnostics)?.open ?? false;
  }

  private draw(): void {
    const { view } = this.battle;
    if (this.renderer.consumeEvents && view.readEvents) {
      const page = view.readEvents(this.cursor, 4096);
      this.cursor = page.cursor;
      if (page.events.length || page.dropped || page.sessionChanged) {
        try {
          this.renderer.consumeEvents(page);
        } catch (error) {
          this.consumerFailure = error instanceof Error ? error.message : "Renderer event consumer failed";
        }
      }
    }
    try {
      const marked = this.battle.configuration.rules.frontline;
      this.renderer.draw(view, marked ? {
        feedback: this.review?.mode === "arms" && (isTacticalReview(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value) || isUnitReview(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value) ||
          isPhaseD(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value) && this.reviewVersion === "latest"),
        statuses: this.showOrders,
        mountedTrial: !!this.battle.configuration.rules.cavalryTrial,
        orders: this.showOrders ? this.battle.describeContactLine() ?? [] : [],
        obstacles: this.battle.terrain.definition.obstacles,
        highland: this.battle.terrain.highland, tracks: this.tracks,
      } : undefined, this.battle.configuration.attackCadenceTrial ? 1 / this.battle.hz : undefined);
    } catch (error) {
      this.rendererFailure = error instanceof Error ? error.message : "Renderer draw failed";
    }
  }

  private restartClock(resetSpeed = false): void {
    this.clock.reset(resetSpeed);
    // A frame interval that straddles pause/resume or a speed switch is not playable time.
    this.last = undefined;
  }

  private readonly frame = (stamp: number) => {
    if (this.disposed) return;
    const elapsed = this.last === undefined ? 0 : (stamp - this.last) / 1000;
    this.last = stamp;
    const measure = this.debugOpen;
    if (this.playing) {
      if (this.fast) {
        for (let i = 0; i < 40 && this.battle.acceptsCommands; i++) this.advanceStep(measure);
      } else {
        this.clock.advance(elapsed, () => this.advanceStep(measure));
      }
      if (!this.battle.acceptsCommands) this.playing = this.fast = false;
    }
    this.draw();
    if (
      measure !== this.debugWasOpen || (!this.battle.acceptsCommands && this.hudTime !== this.battle.time) ||
      Math.abs(this.battle.time - this.hudTime) >= 0.2
    )
      this.updateStatus();
    this.frameId = requestAnimationFrame(this.frame);
  };

  private render(): void {
    this.draw();
    this.updateStatus();
  }

  private updateStatus(): void {
    const { battle } = this,
      end = battle.result,
      powers = battle.fault ? undefined : battle.powers;
    const battleSeconds = battle.configuration.limits.battleSeconds;
    const phase = battle.configuration.rules.regimentFlanks;
    const phaseD = this.review?.mode === "arms" && isPhaseD(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value);
    const unitReview = this.review?.mode === "arms" && isUnitReview(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value);
    const deploymentControl = this.root.querySelector<HTMLElement>("[data-deployment-control]");
    if (deploymentControl) deploymentControl.hidden = !phaseD || this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value !== "DT";
    const title = battle.configuration.tactics || isTacticalReview(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value)
      ? `IDLEARMY V4.3 · Phase B${battle.configuration.tactics?.mountedNeighbourBearing || battle.configuration.tactics?.deploymentBearing || isTacticalReview(this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value) ? ".1" : ""}` : unitReview || battle.configuration.unitCatalog ? "IDLEARMY V4.3 · Phase A" : phaseD ? "IDLEARMY V4.2 · Phase D" :
      battle.configuration.rulesVersion === "v4-engagement-formation-bridges-1" ? "IDLEARMY V4.2 · C.3.10" :
      battle.configuration.rules.cavalryTrial?.stableMeleeRoute ? "IDLEARMY V4.2 · C.3.9" :
      battle.configuration.rules.cavalryTrial?.infantryFriendlyFootprint ? "IDLEARMY V4.2 · C.3.8" :
      battle.configuration.rules.cavalryTrial?.conditionalLine ? "IDLEARMY V4.2 · C.3.7" :
      battle.configuration.rules.highlandBowAscent ? "IDLEARMY V4.2 · C.4.1.1" :
      battle.configuration.rules.highlandBowReengage ? "IDLEARMY V4.2 · C.4 試驗" :
      battle.configuration.rules.cavalryTrial?.impactLine ? "IDLEARMY V4.2 · C.3.6 試驗" :
      battle.configuration.rules.cavalryTrial?.wedge ? "IDLEARMY V4.2 · C.3.4" :
      battle.configuration.rules.terrainMarch ? "IDLEARMY V4.2 · 地形與固守" :
      battle.configuration.rules.cavalryTrial?.handoff === "rejoin" ? "IDLEARMY V4.2 · C.3.2" :
      battle.configuration.rules.cavalryTrial ? "IDLEARMY V4.2 · C.3" :
      battle.configuration.rules.rampAssault ? "IDLEARMY V4.2 · C.2.3" :
      battle.configuration.rules.rangedLine ? "IDLEARMY V4.2 · C.2" :
      battle.configuration.rules.meleeBehaviors && Object.keys(battle.configuration.rules.meleeBehaviors).length
      ? "IDLEARMY V4.2 · Phase C.1" : battle.configuration.rules.dynamicFrontage?.rejoin ? "IDLEARMY V4.2 · Phase B.5.1" :
      battle.configuration.rules.dynamicFrontage ? "IDLEARMY V4.2 · Phase B.5" :
      battle.configuration.rules.meleeContact ? "IDLEARMY V4.2 · Phase B.4" :
      phase ? `IDLEARMY V4.2 · Phase ${phase.toUpperCase().replace("B", "B.")}` :
      battle.configuration.rules.frontline === "contact-wrap" ? "IDLEARMY V4.2 · Phase A.3" :
      battle.configuration.rules.frontline === "two-rank" ? "IDLEARMY V4.2 · Phase A.2" :
      battle.configuration.rules.frontline === "pressure" ? "IDLEARMY V4.2 · Phase A.1" :
      battle.configuration.rules.frontline === "experiment" ? "IDLEARMY V4.2 · Phase A" :
      battle.configuration.rules.engagement ? "IDLEARMY V4.2" : "IDLEARMY V4.0";
    this.root.querySelector("h1")!.textContent = title;
    document.title = `${title} · ${this.review ? "人工驗收" : "Debug Battle Sandbox"}`;
    this.hudTime = battle.time;
    const sides = battle.armies.map((army) => {
      const officers = army.formations.filter((f) => f.officer.hp > 0).length;
      return `${army.side === 0 ? "我方" : "敵方"}：${army.formations.length} 方陣，${battle.store.alive[army.side] - officers} 士兵＋${officers} 士官${powers ? `，戰力 ${powers[army.side].toFixed(2)}` : ""}`;
    });
    const verdict = battle.fault ? `｜故障（tick ${battle.fault.tick}）：${battle.fault.message}` : end
      ? `｜${end.reason === "timeLimit" ? "達時限" : "一方陣亡"}：${end.resolution === "unresolved" ? "平手規則未定" : end.resolution === "draw" ? "平手" : end.winnerArmyId === battle.armies[0].id ? "我方勝利" : "敵方勝利"}`
      : "";
    const status = this.root.querySelector<HTMLOutputElement>(ui.status)!;
    const attackPercent = Math.round(regimentTacticsConfiguration.rules.unitProfiles.infantry.interval /
      battle.configuration.rules.unitProfiles.infantry.interval * 100);
    if (this.review) {
      status.dataset.configuration = battle.configuration.version;
      status.dataset.attackPercent = String(attackPercent);
      status.dataset.renderMs = String(this.renderer.renderMs ?? 0);
      status.dataset.feedback = unitReview || phaseD && this.reviewVersion === "latest" ? "on" : "off";
    }
    status.textContent =
      `${(end?.seconds ?? Math.min(battleSeconds, battle.time)).toFixed(1)} / ${battleSeconds} 秒${verdict}｜攻速 ${attackPercent}%｜${sides.join("｜")}｜繪製 ${this.renderer.drawnSoldiers} 人｜${battle.configuration.rulesVersion}｜Git ${battleProgram.commit ?? "未知"}${battleProgram.dirty ? "（含未提交）" : ""}`;
    this.root.querySelector(ui.play)!.textContent = this.playing
      ? "暫停"
      : "開始";
    const speed = this.root.querySelector<HTMLButtonElement>(ui.speed)!;
    speed.textContent = `${this.clock.speed}×`;
    speed.setAttribute("aria-label", `戰鬥倍速：${speed.textContent}`);
    const debug = this.root.querySelector<HTMLDetailsElement>(ui.diagnostics);
    this.debugWasOpen = debug?.open ?? false;
    if (debug?.open) debug.querySelector("pre")!.textContent = JSON.stringify({
      ...describeBattle(battle), clock: this.clock.diagnostics,
      tickMs: this.session.lastTickMs, renderMs: this.renderer.renderMs, events: battle.events.diagnostics,
      consumerFailure: this.consumerFailure, rendererFailure: this.rendererFailure,
    }, null, 2);
    for (const button of this.root.querySelectorAll<HTMLButtonElement>(ui.buttons)) {
      if (button.dataset.action === "rule-latest" || button.dataset.action === "rule-baseline") {
        if(this.review?.mode==="arms") {
          const key=this.root.querySelector<HTMLSelectElement>(ui.scenario)!.value;
          const labels=isTacticalReview(key)?[playtestRelease ? `${playtestRelease.playtestVersion}｜B.1` : "V4.3 B.1","2612140142｜B 原版"]:
            isUnitReview(key)?[playtestRelease ? `${playtestRelease.playtestVersion}｜兵種` : "V4.3 兵種","2612132035｜基準"]:
            isPhaseD(key)?[playtestRelease ? `${playtestRelease.playtestVersion}｜回饋開` : "Phase D 回饋","2612131717｜基準回饋"]:
            isRoutingReview(key)?
            [playtestRelease ? `${playtestRelease.playtestVersion}｜${playtestRelease.summary}` : "C.3.9｜騎兵路線","2612131117｜舊版"] :
            isFootprintReview(key)?["2612131117｜友軍碰撞","2612131053｜舊版"]:
            isMountedReview(key)?["2612131053｜騎兵續戰","6e2addd｜舊版"]:
            isBowReview(key)?["修正版","0b03185 原版"]:reviewLabels(key);
          button.textContent=labels[button.dataset.action==="rule-latest"?0:1];
        }
        button.setAttribute("aria-pressed", String(button.dataset.action === `rule-${this.reviewVersion}`));
        continue;
      }
      button.disabled =
        button.dataset.action !== "load" && button.dataset.action !== "replay" && button.dataset.action !== "overlay" &&
        (!battle.acceptsCommands ||
          (button.dataset.action === "officer" &&
            !(battle.armies[0].formations[0]?.officer.hp > 0)));
    }
  }
}

import { BattleEngine } from "../battle/engine";
import {
  battleSetup,
  newProgress,
  newRun,
  newRegimentRun,
  nextStage,
  recruit,
  settleBattle,
  upgradeMeta,
  beginBattle,
  retireRun,
  selectFormation,
} from "../campaign/progress";
import { expeditionBalance as B, heroes } from "../data/balance";
import { metaUpgrades } from "../data/campaign";
import { formations } from "../data/formations";
import { PresentationCursor } from "../battle/events";
import {
  unitKinds,
  type ExpeditionSave,
  type HeroKind,
  type MetaKey,
  type UnitKind,
  type FormationId,
} from "../model";
import { SaveRepository, type StoragePort } from "../platform/storage";
import { BattleRenderer } from "../rendering/renderer";
import { renderView, selectors, type Screen } from "../ui/view";
import { BattleClock } from "./battle-clock";
import { createTerrainArt } from "../rendering/terrain-art";
import { BattleAudio } from "./battle-audio";
import {
  feedbackSelectors,
  skillFeedback,
  skillSummary,
} from "../ui/skill-feedback";
import { selectRunUpgrade } from "../campaign/rewards";
import { allRunUpgrades as runUpgrades } from "../data/basic-upgrades";
import {
  buyRegiment,
  moveRegiment,
  addRegimentMembers,
  regimentById,
  sellRegiment,
} from "../campaign/regiments";
import { availableNodes, enterRoute } from "../campaign/routes";
import { regimentSelectors } from "../ui/regiment-view";
import { regimentRules } from "../data/regiments";
import { BattleEffects } from "../rendering/battle-effects";
import { SkillPresentation } from "./skill-presentation";
import { PresentationPreferenceStore } from "../platform/presentation-preferences";
import { CameraInput } from "./camera-input";
import { drawLeaderPortrait } from "../rendering/leader-portrait";
import { boardLayout, resizeBoardCell } from "../ui/board-layout";
import { drawCampaignMap } from "../rendering/campaign-map-art";
import type { DecisionCampaign } from "../trials/decision-campaign";
import { readDecisionFeedback, decisionSelectors } from "../ui/decision-view";
import { skillOpportunity } from "../trials/skill-opportunity";

export class GameController {
  private readonly repository;
  private progress: ExpeditionSave;
  private screen: Screen;
  private hero: HeroKind = "warrior";
  private tab: "recruit" | "army" | "abilities" = "recruit";
  private batch = 10;
  private engine: BattleEngine;
  private renderer!: BattleRenderer;
  private paused = false;
  private readonly clock = new BattleClock();
  private lastTime = 0;
  private lastHud = 0;
  private toastUntil = 0;
  private readonly lab: boolean;
  private frameHandle = 0;
  private readonly simTimes: number[] = [];
  private readonly drawTimes: number[] = [];
  private readonly frameTimes: number[] = [];
  private bindings = new Map<string, HTMLElement>();
  private readonly presentationCursor = new PresentationCursor();
  private presentedEvents = 0;
  private readonly audio = new BattleAudio();
  private readonly effects = new BattleEffects();
  private readonly skillPresentation = new SkillPresentation();
  private readonly preferences: PresentationPreferenceStore;
  private readonly reducedMotion = Boolean(
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  private shake = true;
  private damageNumbers = false;
  private skillBanner = "";
  private selectedRegiment?: string;
  private shopOpen = false;
  private boardWing = window.innerWidth >= 1200 ? "all" : "left";
  private boardCellSize: number = boardLayout.defaultCell;
  private selectedRoute?: string;
  private selectedEmptySlot?: number;
  private dragRegiment?: string;
  private readonly cameraInput: CameraInput;

  constructor(
    private readonly root: HTMLElement,
    storage: StoragePort,
    labCount = 0,
    private readonly trial?: DecisionCampaign,
  ) {
    this.preferences = new PresentationPreferenceStore(storage, labCount > 0);
    const preferences = this.preferences.load();
    this.audio.enabled = preferences.sound;
    this.shake = preferences.shake;
    this.damageNumbers = preferences.damageNumbers;
    this.repository = new SaveRepository(storage, trial?.rewardPolicy);
    this.progress = this.repository.load();
    trial?.rememberPreparation(this.progress);
    this.lab = labCount > 0;
    this.screen = this.progress.run?.phase ?? "select";
    if (this.progress.run) this.hero = this.progress.run.hero;
    else if (trial) this.hero = trial.hero;
    const draft =
      this.progress.run ?? newRun(this.progress.profile, this.hero, "preview");
    if (this.lab) {
      this.progress = newProgress();
      this.progress.run = newRun(this.progress.profile, this.hero, "lab");
      const count = Math.max(
        4,
        Math.min(B.armyCap, Math.floor(labCount / 4) * 4),
      );
      this.progress.run.roster = Array.from({ length: count }, (_, id) => ({
        id,
        kind: unitKinds[id % 4],
        wounded: false,
      }));
      this.progress.run.nextSoldierId = count;
      this.progress.run.phase = "battle";
      this.engine = new BattleEngine({
        ...battleSetup(this.progress.run),
        enemies: unitKinds.map((kind) => ({ kind, count: count / 4 })),
        enemyScale: 1,
      });
      this.screen = "battle";
    } else
      this.engine = new BattleEngine(trial?.setup(draft) ?? battleSetup(draft));
    root.addEventListener("click", this.handleClick);
    root.addEventListener("change", this.handleChange);
    root.addEventListener("dragstart", this.handleDragStart);
    root.addEventListener("dragover", this.handleDragOver);
    root.addEventListener("drop", this.handleDrop);
    root.addEventListener("dragend", this.handleDragEnd);
    this.cameraInput = new CameraInput(
      root,
      () => this.screen === "battle",
      (action, data) => this.dispatch(action, data),
    );
    document.addEventListener("visibilitychange", this.onVisibility);
  }
  start(): void {
    this.show();
    this.frameHandle = requestAnimationFrame(this.frame);
  }
  dispose(): void {
    this.audio.dispose();
    this.skillPresentation.dispose();
    this.cameraInput.dispose();
    cancelAnimationFrame(this.frameHandle);
    this.root.removeEventListener("click", this.handleClick);
    this.root.removeEventListener("change", this.handleChange);
    this.root.removeEventListener("dragstart", this.handleDragStart);
    this.root.removeEventListener("dragover", this.handleDragOver);
    this.root.removeEventListener("drop", this.handleDrop);
    this.root.removeEventListener("dragend", this.handleDragEnd);
    document.removeEventListener("visibilitychange", this.onVisibility);
  }
  get diagnostics(): Readonly<Record<string, unknown>> {
    const report = (values: number[]) => {
      const sorted = [...values].sort((a, b) => a - b);
      return {
        mean: values.reduce((n, v) => n + v, 0) / (values.length || 1),
        p95: sorted[Math.floor(sorted.length * 0.95)] ?? 0,
      };
    };
    return {
      screen: this.screen,
      decisionTrial: this.trial?.view(this.progress) ?? null,
      sessionId: this.engine.sessionId,
      selectedFormation: this.progress.run?.selectedFormation ?? "standard",
      runUpgrades: { ...this.progress.run?.runUpgrades },
      pendingOffer: this.progress.run?.pendingOffer
        ? structuredClone(this.progress.run.pendingOffer)
        : null,
      presentedEvents: this.presentedEvents,
      statistics: {
        damage: this.engine.statistics.damage,
        kills: this.engine.statistics.kills,
        casualties: this.engine.statistics.casualties,
        skills: {
          ...this.engine.statistics.skills,
          last: this.engine.statistics.skills.last
            ? { ...this.engine.statistics.skills.last }
            : null,
        },
        cavalry: this.engine.statistics.cavalry.map((report) => ({
          ...report,
        })),
      },
      lab: this.lab,
      seconds: this.engine.time,
      speed: this.clock.speed,
      soldiers: this.engine.store.units.filter((u) => !u.hero).length,
      audit: { ...this.renderer.audit },
      simulationMs: report(this.simTimes),
      renderingMs: report(this.drawTimes),
      frameMs: report(this.frameTimes),
      livingBySide: [...this.engine.store.alive],
      result: this.engine.result?.reason ?? null,
      audio: this.audio.diagnostics,
      presentation: {
        particles: this.effects.particles.activeCount,
        reducedMotion: this.reducedMotion,
        damageNumbers: this.damageNumbers,
        banner: this.skillBanner,
      },
      formationAnchor: { ...this.engine.formation.anchors[0] },
      positions: this.engine.store.units
        .filter((u) => u.team === 0 && u.hp > 0)
        .map((u) => ({
          id: u.id,
          x: u.x,
          y: u.y,
          target: u.target,
          attackAt: u.attackAt,
          slotX: u.slotX,
          slotY: u.slotY,
        })),
    };
  }
  private readonly onVisibility = (): void => {
    this.audio.setVisibility(document.hidden);
    if (document.hidden && this.screen === "battle") {
      this.paused = true;
      this.clock.reset();
      this.updateHud();
    }
    this.lastTime = 0;
  };
  private readonly handleClick = (event: MouseEvent): void => {
    const button = (event.target as Element).closest<HTMLButtonElement>(
      selectors.action,
    );
    if (!button || button.disabled) return;
    this.dispatch(button.dataset.action ?? "", button.dataset);
    this.audio.unlock();
  };
  private readonly handleChange = (event: Event): void => {
    const select = (event.target as Element).closest<HTMLSelectElement>(
      selectors.formationChoice,
    );
    if (select && !select.disabled)
      this.dispatch("formation", { formation: select.value });
  };
  private readonly handleDragStart = (event: DragEvent): void => {
    const el = (event.target as Element).closest<HTMLElement>(
      regimentSelectors.drag,
    );
    if (!el || this.screen !== "preparation") {
      event.preventDefault();
      return;
    }
    this.dragRegiment = el.dataset.regimentDrag;
    el.closest(regimentSelectors.slot)?.classList.add("dragging");
    event.dataTransfer?.setData("text/plain", this.dragRegiment ?? "");
  };
  private readonly handleDragOver = (event: DragEvent): void => {
    if (!this.dragRegiment) return;
    for (const cell of this.root.querySelectorAll(".drop-target"))
      cell.classList.remove("drop-target");
    const target = (event.target as Element).closest<HTMLElement>(
      regimentSelectors.slot,
    );
    if (!target || target.classList.contains("locked")) return;
    event.preventDefault();
    target.classList.add("drop-target");
  };
  private readonly handleDrop = (event: DragEvent): void => {
    const el = (event.target as Element).closest<HTMLElement>(
      regimentSelectors.slot,
    );
    if (!el || !this.dragRegiment) return;
    event.preventDefault();
    this.dispatch("regiment-move", {
      regiment: this.dragRegiment,
      slot: el.dataset.boardSlot,
    });
    this.dragRegiment = undefined;
  };
  private readonly handleDragEnd = (): void => {
    this.dragRegiment = undefined;
    for (const cell of this.root.querySelectorAll(regimentSelectors.feedback))
      cell.classList.remove("dragging", "drop-target");
  };
  private centerBoard(): void {
    const board = this.root.querySelector<HTMLElement>(regimentSelectors.board);
    if (!board) return;
    const bodies = [
      ...board.querySelectorAll<HTMLElement>(regimentSelectors.drag),
    ];
    const target =
      bodies.find(
        (el) =>
          el.dataset.regimentDrag === this.selectedRegiment &&
          el.getClientRects().length,
      ) ?? bodies.find((el) => el.getClientRects().length);
    if (!target) {
      board.scrollLeft = 0;
      board.scrollTop = 0;
      return;
    }
    const box = board.getBoundingClientRect(),
      cell = target.getBoundingClientRect();
    board.scrollLeft += cell.x + cell.width / 2 - box.x - box.width / 2;
    board.scrollTop += cell.y + cell.height / 2 - box.y - box.height / 2;
  }
  private save(): void {
    if (!this.lab) this.repository.save(this.progress);
  }
  private preview(): void {
    const run =
      this.progress.run ?? newRun(this.progress.profile, this.hero, "preview");
    this.engine = new BattleEngine(this.trial?.setup(run) ?? battleSetup(run));
  }
  private show(): void {
    const previousMap = this.root.querySelector(".tf-map-scroll");
    const mapScroll = previousMap?.scrollTop;
    const previousBoard = this.root.querySelector(regimentSelectors.board);
    const boardScroll = previousBoard
      ? { x: previousBoard.scrollLeft, y: previousBoard.scrollTop }
      : null;
    this.skillPresentation.attach(this.engine.events, this.engine.hero.id);
    this.skillBanner = "";
    const canvas = renderView(this.root, {
      progress: this.progress,
      trialMode: !!this.trial,
      trial: this.trial?.view(this.progress),
      screen: this.screen,
      hero: this.hero,
      tab: this.tab,
      batch: this.batch,
      warning: this.repository.warning,
      selectedRegiment: this.selectedRegiment,
      shopOpen: this.shopOpen,
      boardWing: this.boardWing,
      boardCellSize: this.boardCellSize,
      selectedEmptySlot: this.selectedEmptySlot,
      selectedRoute: this.selectedRoute,
      ...(this.engine.result
        ? { cavalryReport: this.engine.statistics.cavalry[0] }
        : {}),
    });
    this.renderer = new BattleRenderer(canvas, this.effects);
    const board = this.root.querySelector(regimentSelectors.board);
    if (board) {
      board.scrollLeft = boardScroll?.x ?? 0;
      board.scrollTop = boardScroll?.y ?? 0;
      if (!boardScroll) this.centerBoard();
    }
    if (this.screen === "map") {
      const map = this.root.querySelector<HTMLElement>(".tf-map-scroll");
      const current = this.root.querySelector<HTMLElement>(
        '[data-map-current="true"]',
      );
      if (map && current)
        map.scrollTop =
          mapScroll ?? Math.max(0, current.offsetTop - map.clientHeight * 0.35);
      const art = this.root.querySelector<HTMLCanvasElement>(
        "[data-campaign-art]",
      );
      if (art && this.progress.run) drawCampaignMap(art, this.progress.run);
    }
    this.bindings = new Map(
      [...this.root.querySelectorAll<HTMLElement>("[data-bind]")].map((el) => [
        el.dataset.bind!,
        el,
      ]),
    );
    for (const icon of this.root.querySelectorAll<HTMLCanvasElement>(
      selectors.unitIcon,
    )) {
      const ctx = icon.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.translate(32, 34);
      ctx.scale(2.4, 2.4);
      ctx.drawImage(
        this.renderer.cache.get(
          icon.dataset.unitIcon as UnitKind,
          0,
          "idle",
          0,
          0,
          0,
          Number(icon.dataset.tier ?? 3),
        ),
        -32,
        -32,
      );
    }
    for (const preview of this.root.querySelectorAll<HTMLCanvasElement>(
      regimentSelectors.portrait,
    )) {
      const group = this.progress.run?.regiments?.find(
        (g) => g.regimentId === preview.dataset.leaderPortrait,
      );
      if (group) drawLeaderPortrait(preview, group, this.renderer.cache);
    }
    const terrainIcon = this.root.querySelector<HTMLCanvasElement>(
      selectors.terrainIcon,
    );
    if (terrainIcon) {
      const ctx = terrainIcon.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      const art = createTerrainArt(
        this.engine.setup.terrain,
        this.engine.setup.world,
        this.engine.setup.highlandId,
      );
      const scale = Math.min(192 / art.width, 80 / art.height);
      ctx.clearRect(0, 0, 192, 80);
      ctx.drawImage(
        art,
        (192 - art.width * scale) / 2,
        0,
        art.width * scale,
        art.height * scale,
      );
    }
    if (
      this.screen !== "map" &&
      (this.screen !== "preparation" || !this.progress.run?.regiments)
    )
      this.renderer.render(
        this.engine.view,
        this.screen !== "battle" && this.screen !== "result",
        undefined,
        {
          shake: this.shake,
          reducedMotion: this.reducedMotion,
          damageNumbers: this.damageNumbers,
        },
      );
    this.updateHud();
  }
  private dispatch(action: string, data: DOMStringMap): void {
    if (this.trial && action.startsWith("trial-")) {
      if (action === "trial-feedback") {
        this.trial.recordFeedback(
          this.progress,
          readDecisionFeedback(this.root),
        );
        this.show();
        return;
      }
      if (action === "trial-replay" || action === "trial-rebuild") {
        const restored = this.trial.restore(action === "trial-rebuild");
        if (restored) {
          this.progress = restored;
          this.screen = "preparation";
          this.paused = false;
          this.clock.reset(true);
          this.selectedRegiment = undefined;
          this.save();
          this.preview();
          this.show();
        }
        return;
      }
      if (action === "trial-restart") {
        this.progress = newProgress();
        this.screen = "select";
        this.selectedRegiment = undefined;
        this.save();
        this.preview();
        this.show();
        return;
      }
    }
    if (action === "camera-pan") {
      if (this.screen === "battle")
        this.renderer.panCamera(Number(data.dx) || 0, Number(data.dy) || 0);
      return;
    }
    if (
      action === "camera-in" ||
      action === "camera-out" ||
      action === "camera-reset"
    ) {
      if (this.screen !== "battle") return;
      if (action === "camera-reset") this.renderer.resetCamera();
      else this.renderer.zoomCamera(action === "camera-in" ? 1.2 : 1 / 1.2);
      return;
    }
    if (action === "shop-toggle") {
      this.shopOpen = !this.shopOpen;
      this.show();
      return;
    }
    if (
      action === "shake" ||
      action === "sound" ||
      action === "damage-numbers"
    ) {
      if (action === "shake") this.shake = !this.shake;
      else if (action === "sound") this.audio.toggle();
      else this.damageNumbers = !this.damageNumbers;
      this.preferences.save({
        sound: this.audio.enabled,
        shake: this.shake,
        damageNumbers: this.damageNumbers,
      });
      this.updateHud();
      return;
    }
    const run = this.progress.run;
    if (action === "board-zoom" && this.screen === "preparation") {
      const old = this.root.querySelector<HTMLElement>(regimentSelectors.board);
      const center = old
        ? {
            x: (old.scrollLeft + old.clientWidth / 2) / old.scrollWidth,
            y: (old.scrollTop + old.clientHeight / 2) / old.scrollHeight,
          }
        : null;
      this.boardCellSize = resizeBoardCell(
        this.boardCellSize,
        data.direction ?? "",
      );
      this.show();
      const next = this.root.querySelector<HTMLElement>(
        regimentSelectors.board,
      );
      if (data.direction === "reset") this.centerBoard();
      else if (next && center) {
        next.scrollLeft = center.x * next.scrollWidth - next.clientWidth / 2;
        next.scrollTop = center.y * next.scrollHeight - next.clientHeight / 2;
      }
      return;
    }
    if (
      action === "board-wing" &&
      this.screen === "preparation" &&
      (data.wing === "left" || data.wing === "right" || data.wing === "all")
    ) {
      this.boardWing = data.wing;
      this.selectedEmptySlot = undefined;
      this.show();
      this.centerBoard();
      return;
    }
    if (run && action.startsWith("regiment-")) {
      if (run.phase !== "preparation" || !run.regiments) return;
      if (action === "regiment-focus") {
        const group = regimentById(run, data.regiment ?? "");
        this.selectedRegiment = group?.regimentId;
        this.selectedEmptySlot = undefined;
        if (group && this.boardWing !== "all")
          this.boardWing = group.slotIndex % 10 < 5 ? "left" : "right";
        this.shopOpen = false;
        this.show();
        this.centerBoard();
        return;
      }
      let changed = false;
      if (action === "regiment-slot") {
        const slot = Number(data.slot),
          target = run.regiments.find((g) => g.slotIndex === slot);
        if (
          this.selectedRegiment &&
          target?.regimentId !== this.selectedRegiment
        ) {
          changed = moveRegiment(run, this.selectedRegiment, slot);
        } else {
          this.selectedRegiment =
            target?.regimentId === this.selectedRegiment
              ? undefined
              : target?.regimentId;
          this.selectedEmptySlot = target ? undefined : slot;
        }
      } else if (
        action === "regiment-buy" &&
        unitKinds.includes(data.kind as UnitKind)
      ) {
        changed = buyRegiment(
          run,
          data.kind as UnitKind,
          this.selectedEmptySlot,
        );
        if (changed) {
          this.shopOpen = false;
          this.selectedRegiment = run.regiments.at(-1)?.regimentId;
          if (this.boardWing !== "all")
            this.boardWing =
              run.regiments.at(-1)!.slotIndex % 10 < 5 ? "left" : "right";
          this.selectedEmptySlot = undefined;
        }
      } else if (action === "regiment-add") {
        changed = addRegimentMembers(run, data.regiment ?? "");
        if (changed) this.selectedRegiment = data.regiment;
      } else if (action === "regiment-move") {
        changed = moveRegiment(run, data.regiment ?? "", Number(data.slot));
        if (changed) this.selectedRegiment = data.regiment;
      } else if (action === "regiment-sell") {
        const g = regimentById(run, data.regiment ?? "");
        if (
          g &&
          window.confirm(
            `出售這個兵團及其 ${g.memberSoldierIds.length} 名士兵，退還 ${Math.floor(g.investedGold * regimentRules.refundRate)} 金幣？`,
          )
        ) {
          changed = sellRegiment(run, g.regimentId);
          if (changed) this.selectedRegiment = undefined;
        }
      }
      if (changed) {
        this.save();
        this.preview();
      }
      this.show();
      if (changed && action === "regiment-buy") this.centerBoard();
      if (changed)
        this.toast(action === "regiment-add" ? "士兵已加入兵團" : "兵團已更新");
      return;
    }
    if (
      run &&
      action === "route-peek" &&
      availableNodes(run).some((n) => n.nodeId === data.node)
    ) {
      this.selectedRoute = data.node;
      this.show();
      return;
    }
    if (action === "route-dismiss" && this.screen === "map") {
      this.selectedRoute = undefined;
      this.show();
      return;
    }
    if (
      run &&
      action === "route-enter" &&
      (!this.trial || this.trial.allowsRoute(run, data.node ?? "")) &&
      enterRoute(run, data.node ?? "")
    ) {
      this.trial?.rememberPreparation(this.progress);
      this.selectedRoute = undefined;
      this.selectedRegiment = undefined;
      this.selectedEmptySlot = undefined;
      this.screen = "preparation";
      this.save();
      this.preview();
      this.show();
      return;
    }
    if (
      action === "formation" &&
      run &&
      data.formation &&
      Object.hasOwn(formations, data.formation)
    ) {
      const id = data.formation as FormationId;
      if (run.phase === "battle" && !this.engine.setFormation(id)) return;
      if (selectFormation(run, id)) {
        this.save();
        if (run.phase === "preparation") {
          this.preview();
          this.show();
        }
        this.toast(`切換為：${formations[id].name}`);
      }
      return;
    }
    if (
      action === "hero" &&
      this.screen === "select" &&
      data.kind &&
      Object.hasOwn(heroes, data.kind)
    ) {
      this.hero = data.kind as HeroKind;
      this.preview();
      this.show();
      return;
    }
    if (
      action === "begin" &&
      this.screen === "select" &&
      (!run || run.banked)
    ) {
      this.progress.run =
        this.trial?.create(this.hero) ??
        newRegimentRun(this.progress.profile, this.hero, crypto.randomUUID());
      this.screen = "preparation";
      this.trial?.rememberPreparation(this.progress);
      this.save();
      this.preview();
      this.show();
      return;
    }
    if (
      action === "tab" &&
      (data.tab === "recruit" ||
        data.tab === "army" ||
        data.tab === "abilities")
    ) {
      this.tab = data.tab;
      this.show();
      return;
    }
    if (action === "batch" && [1, 10, 50].includes(Number(data.count))) {
      this.batch = Number(data.count);
      this.show();
      return;
    }
    if (
      action === "recruit" &&
      run &&
      unitKinds.includes(data.kind as UnitKind)
    ) {
      if (recruit(run, data.kind as UnitKind, this.batch)) {
        this.save();
        this.preview();
        this.show();
        this.toast(`軍隊增加 ${this.batch} 人`);
      }
      return;
    }
    if (action === "fight" && run?.phase === "preparation") {
      if (!(run.roster.length || run.regiments?.length)) return;
      this.trial?.beforeBattle(this.progress);
      this.engine = new BattleEngine(
        this.trial?.setup(run) ?? battleSetup(run),
      );
      this.trial?.attach(this.engine);
      beginBattle(run);
      this.screen = "battle";
      this.paused = false;
      this.clock.reset(true);
      this.save();
      this.show();
      return;
    }
    if (action === "skill" && this.screen === "battle") {
      const result = this.paused ? "paused" : this.engine.requestSkill();
      this.toast(
        result === "cast"
          ? `${heroes[this.hero].skill} · ${skillFeedback.cast}`
          : skillFeedback[result],
      );
      this.updateHud();
      return;
    }
    if (action === "pause" && this.screen === "battle") {
      this.paused = !this.paused;
      this.clock.reset();
      this.updateHud();
      return;
    }
    if (action === "speed" && this.screen === "battle") {
      this.clock.cycleSpeed();
      this.updateHud();
      return;
    }
    if (
      action === "next" &&
      run &&
      (!this.trial || run.stage < 2) &&
      nextStage(run)
    ) {
      this.screen = "reward";
      this.save();
      this.show();
      return;
    }
    if (
      action === "reward" &&
      run &&
      data.offer &&
      data.upgrade &&
      selectRunUpgrade(run, data.offer, data.upgrade, this.trial?.rewardPolicy)
    ) {
      this.trial?.afterReward(this.progress);
      this.screen = run.phase;
      this.save();
      this.preview();
      this.show();
      this.toast(
        `取得能力：${runUpgrades.find((d) => d.id === data.upgrade)!.name}`,
      );
      return;
    }
    if (action === "meta" && run?.banked) {
      this.screen = "meta";
      this.show();
      return;
    }
    if (
      action === "meta-upgrade" &&
      data.key &&
      Object.hasOwn(metaUpgrades, data.key) &&
      upgradeMeta(this.progress, data.key as MetaKey)
    ) {
      this.save();
      this.show();
      return;
    }
    if (action === "new-expedition" && run?.banked) {
      this.progress.run = null;
      this.screen = "select";
      this.save();
      this.preview();
      this.show();
      return;
    }
    if (
      action === "retire" &&
      run?.phase === "preparation" &&
      window.confirm(
        "結束這次遠征並結算傳承點數？本次招募的軍隊不會帶入新的遠征。",
      )
    ) {
      retireRun(this.progress);
      this.screen = "result";
      this.save();
      this.show();
    }
  }
  private toast(message: string): void {
    const el = this.root.querySelector<HTMLElement>(selectors.toast);
    if (el) {
      el.textContent = message;
      el.classList.add("visible");
      this.toastUntil = performance.now() + 1800;
    }
  }
  private updateHud(): void {
    const run = this.progress.run,
      battle = this.engine;
    const windowHint = this.root.querySelector(decisionSelectors.skill);
    if (windowHint) {
      windowHint.textContent = skillOpportunity(battle).label;
    }
    const set = (key: string, value: string | number) => {
      const el = this.bindings.get(key);
      if (el) el.textContent = String(value);
    };
    set("gold", run?.gold ?? 120);
    set("army", run ? run.roster.length + (run.regiments?.length ?? 0) : 40);
    set("friendly", battle.store.alive[0]);
    set("enemy", battle.store.alive[1]);
    set("casualties", battle.store.dead[0]);
    const promoted = battle.growth.regiments.filter(
      (g) =>
        g.level >
        (battle.setup.regiments?.find((old) => old.regimentId === g.regimentId)
          ?.level ?? g.level),
    );
    set(
      "regiment-growth",
      promoted.length
        ? `${promoted.length} 支兵團已升等 · 最高 Lv.${Math.max(...promoted.map((g) => g.level))}`
        : `兵團累積 ${battle.growth.regiments.reduce((n, g) => n + g.killCount, 0)} 殺`,
    );
    const riders = battle.store.units.filter(
      (u) => u.team === 0 && u.hp > 0 && u.kind === "cavalry",
    );
    const circling = riders.filter(
      (u) => u.raid?.phase === "outward" || u.raid?.phase === "bypass",
    ).length;
    const cavalry = battle.statistics.cavalry[0];
    set(
      "raid-status",
      riders.length || cavalry.backlineHits
        ? `迂迴 ${circling} · 衝擊 ${cavalry.effectiveImpacts} · 受阻 ${cavalry.bracedStops} · 後排命中 ${cavalry.ridersHittingArchers}人`
        : "本隊沒有騎兵",
    );
    if (
      (this.screen === "result" || this.screen === "reward") &&
      run?.result &&
      !battle.result
    ) {
      set(
        "friendly",
        run.regiments
          ? run.roster.length +
              run.regiments.length -
              (run.result.regimentProgress?.filter((g) => g.leaderDied)
                .length ?? 0)
          : run.roster.length - run.result.casualties,
      );
      set("casualties", run.result.casualties);
      set(
        "enemy",
        run.result.victory
          ? 0
          : Math.max(0, battle.store.alive[1] - run.result.kills),
      );
      set("army-caption", "戰果摘要");
    }
    set(
      "clock",
      `${String(Math.floor(battle.time / 60)).padStart(2, "0")}:${String(Math.floor(battle.time % 60)).padStart(2, "0")}`,
    );
    set(
      "battle-status",
      this.screen === "battle"
        ? this.paused
          ? "已暫停"
          : this.lab
            ? "千人演練"
            : "交戰中"
        : this.screen === "result"
          ? "戰鬥結束"
          : this.screen === "reward"
            ? "選擇能力"
            : "軍團集結",
    );
    const hp = this.bindings.get("health") as HTMLProgressElement | undefined;
    if (hp) {
      hp.max = battle.hero.stats.hp;
      hp.value = battle.hero.hp;
    }
    set(
      "health-text",
      `${heroes[this.hero].name} ${Math.ceil(battle.hero.hp)}`,
    );
    for (const kind of unitKinds)
      set(
        `unit-${kind}`,
        battle.store.units.filter(
          (u) => !u.hero && u.hp > 0 && u.team === 0 && u.kind === kind,
        ).length,
      );
    const cooldown = Math.max(
      0,
      Math.ceil(battle.combat.skillReadyAt - battle.time),
    );
    set(
      "skill-cooldown",
      battle.hero.hp <= 0 ? "負傷" : cooldown ? `${cooldown} 秒` : "就緒",
    );
    const skill = this.bindings.get("skill-button") as
      HTMLButtonElement | undefined;
    if (skill) {
      skill.disabled = Boolean(battle.result);
      skill.classList.toggle(
        "tf-not-ready",
        cooldown > 0 || battle.hero.hp <= 0 || this.paused,
      );
    }
    set(
      "skill-result",
      this.skillBanner || skillSummary(battle.statistics.skills, this.hero),
    );
    for (const [key, enabled] of [
      ["shake", this.shake],
      ["sound", this.audio.enabled],
      ["damage-numbers", this.damageNumbers],
    ] as const)
      this.root
        .querySelector(feedbackSelectors.control(key))
        ?.setAttribute("aria-pressed", String(enabled));
    set("pause", this.paused ? "繼續" : "暫停");
    set("speed", `${this.clock.speed}×`);
    const speedButton = this.root.querySelector<HTMLButtonElement>(
      selectors.speedButton,
    );
    if (speedButton) {
      speedButton.dataset.speed = String(this.clock.speed);
      speedButton.setAttribute(
        "aria-label",
        `戰鬥速度 ${this.clock.speed} 倍，點擊切換`,
      );
    }
  }
  private readonly frame = (now: number): void => {
    const elapsed = this.lastTime
      ? Math.min(0.25, (now - this.lastTime) / 1000)
      : 0;
    this.lastTime = now;
    const presentationPaused =
      document.hidden || (this.screen === "battle" && this.paused);
    this.skillPresentation.advance(
      elapsed,
      presentationPaused,
      this.reducedMotion,
      this.clock.speed,
    );
    if (this.screen === "battle" && !this.paused && !this.engine.result) {
      this.frameTimes.push(elapsed * 1000);
      if (this.frameTimes.length > 600) this.frameTimes.shift();
      this.clock.advance(
        elapsed * this.skillPresentation.timeScale(this.paused),
        () => {
          const start = performance.now();
          this.engine.step();
          this.trial?.sample();
          this.simTimes.push(performance.now() - start);
          if (this.simTimes.length > 600) this.simTimes.shift();
          return !this.engine.result;
        },
      );
      if (this.engine.result && !this.lab) {
        settleBattle(
          this.progress,
          this.engine.result,
          this.trial?.rewardPolicy,
        );
        this.trial?.afterBattle(this.progress);
        this.screen = "result";
        this.save();
        this.show();
      }
    }
    const startDraw = performance.now();
    this.presentedEvents += this.presentationCursor.consume(
      this.engine.sessionId,
      this.engine.events.presentation,
    ).length;
    this.audio.consume(
      this.engine.view,
      presentationPaused || this.screen !== "battle",
      this.clock.speed,
      {
        active: this.screen === "battle",
        result: this.engine.result
          ? this.engine.result.victory
            ? "victory"
            : "defeat"
          : null,
        signals: this.skillPresentation.drainAudioSignals(),
      },
    );
    const feedback = this.skillPresentation.frame(
      this.engine.time,
      this.engine.combat.skillReadyAt,
      this.engine.hero.hp > 0,
      this.screen === "battle" && !this.paused,
    );
    this.skillBanner = feedback.banner;
    this.bindings
      .get("skill-button")
      ?.classList.toggle(
        feedbackSelectors.readyClass,
        feedback.readyPulse && !this.reducedMotion && !presentationPaused,
      );
    if (this.screen === "map" && this.progress.run) {
      const art = this.root.querySelector<HTMLCanvasElement>(
        "[data-campaign-art]",
      );
      if (art) drawCampaignMap(art, this.progress.run);
    }
    if (
      this.screen !== "map" &&
      (this.screen !== "preparation" || !this.progress.run?.regiments)
    )
      this.renderer.render(
        this.engine.view,
        this.screen === "preparation" ||
          this.screen === "select" ||
          this.screen === "meta",
        undefined,
        {
          elapsed,
          paused: presentationPaused,
          shake: this.shake,
          reducedMotion: this.reducedMotion,
          damageNumbers: this.damageNumbers,
          feedback,
          finished: Boolean(this.engine.result),
        },
      );
    this.drawTimes.push(performance.now() - startDraw);
    if (this.drawTimes.length > 600) this.drawTimes.shift();
    if (now - this.lastHud > 160) {
      this.updateHud();
      this.lastHud = now;
    }
    if (now > this.toastUntil)
      this.root.querySelector(selectors.toast)?.classList.remove("visible");
    this.frameHandle = requestAnimationFrame(this.frame);
  };
}

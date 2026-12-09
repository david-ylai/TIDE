import {
  decisionTrialRules as R,
  decisionScenes,
  decisionForestRoute,
} from "../data/decision-trials";
import { newRegimentRun, battleSetup } from "../campaign/progress";
import { expeditionBalance } from "../data/balance";
import { routeStage, enterRoute } from "../campaign/routes";
import { migrateExpeditionSave, type StoragePort } from "../platform/storage";
import type {
  ExpeditionSave,
  HeroKind,
  RunState,
  StageDefinition,
} from "../model";
import type { BattleEngine } from "../battle/engine";
import { decisionRewardPolicy } from "./decision-rewards";
import { DecisionBattleReport, type DecisionReport } from "./decision-report";

export interface DecisionFeedback {
  replay: string;
  choice: string;
  next: string;
}
interface TrialMetadata {
  version: 1;
  seed: number;
  checkpoint: ExpeditionSave | null;
  draft: ExpeditionSave | null;
  reports: DecisionReport[];
  feedback: DecisionFeedback | null;
}
export interface DecisionView {
  round: number;
  seed: number;
  scene: StageDefinition;
  threat: string;
  limit: string;
  budget: number;
  spent: number;
  complete: boolean;
  report: DecisionReport | null;
  reports: DecisionReport[];
  feedback: DecisionFeedback | null;
  notice: string;
  routes: {
    node: string;
    name: string;
    terrain: StageDefinition["terrain"];
    enemies: string;
    hint: string;
  }[];
}
export function isolatedDecisionStorage(
  storage: StoragePort,
  seed: number,
): StoragePort {
  const prefix = R.storagePrefix + seed + ".";
  return {
    getItem: (key) => storage.getItem(prefix + key),
    setItem: (key, value) => storage.setItem(prefix + key, value),
  };
}
export class DecisionCampaign {
  readonly rewardPolicy = decisionRewardPolicy;
  private meta: TrialMetadata;
  private active: DecisionBattleReport | null = null;
  private blocked = false;
  notice = "";
  constructor(
    private readonly storage: StoragePort,
    readonly seed: number,
    readonly hero: HeroKind = "warrior",
  ) {
    this.meta = this.empty();
    try {
      const raw = storage.getItem("session");
      if (raw) {
        const m: unknown = JSON.parse(raw);
        if (!m || typeof m !== "object")
          throw new Error("Invalid trial metadata");
        const v = m as TrialMetadata;
        if (
          v.version !== 1 ||
          v.seed !== seed ||
          !Array.isArray(v.reports) ||
          v.reports.length > 3 ||
          !v.reports.every((r) => this.validReport(r)) ||
          (v.feedback !== null && !this.validFeedback(v.feedback))
        )
          throw new Error("Invalid trial metadata");
        for (const key of ["checkpoint", "draft"] as const)
          if (v[key] !== null) {
            const p = migrateExpeditionSave(v[key], true, this.rewardPolicy);
            if (
              !p.run ||
              p.run.stage > 2 ||
              !p.run.id.startsWith(`decision-${seed}-`)
            )
              throw new Error("Invalid trial checkpoint");
            v[key] = p;
          }
        this.meta = v;
      }
    } catch {
      this.blocked = true;
      this.notice = "試玩記錄無法讀取，原記錄保留；本次採暫存模式。";
    }
  }
  private empty(): TrialMetadata {
    return {
      version: 1,
      seed: this.seed,
      checkpoint: null,
      draft: null,
      reports: [],
      feedback: null,
    };
  }
  private validFeedback(f: DecisionFeedback): boolean {
    return (
      !!f &&
      ["0", "1", "2", "none"].includes(f.replay) &&
      [f.choice, f.next].every(
        (s) => typeof s === "string" && s.trim().length > 0 && s.length <= 240,
      )
    );
  }
  private validReport(r: DecisionReport): boolean {
    const numeric = [
      "round",
      "kills",
      "casualties",
      "recovered",
      "seconds",
      "cavalryHits",
      "bracedStops",
      "gapsFilled",
      "skillHits",
      "skillDamage",
      "protectedHits",
      "reforms",
      "spentGold",
    ] as const;
    return (
      !!r &&
      numeric.every((k) => Number.isFinite(r[k]) && r[k] >= 0) &&
      [0, 1, 2].includes(r.round) &&
      typeof r.label === "string" &&
      r.label.length < 100 &&
      typeof r.victory === "boolean" &&
      Array.isArray(r.stories) &&
      r.stories.length <= 2 &&
      r.stories.every((s) => typeof s === "string" && s.length < 200)
    );
  }
  private save(): void {
    if (!this.blocked)
      try {
        this.storage.setItem("session", JSON.stringify(this.meta));
      } catch {
        this.notice = "試玩記錄暫時無法儲存；正式遠征存檔不受影響。";
      }
  }
  create(hero: HeroKind): RunState {
    this.meta = this.empty();
    this.active = null;
    if (!this.blocked) this.notice = "";
    const run = newRegimentRun(
      {
        points: 0,
        upgrades: { vitality: 0, weapons: 0, logistics: 0 },
        completedRuns: 0,
      },
      hero,
      `decision-${this.seed}-${hero}`,
    );
    run.rewardVersion = "legacy";
    run.gold = R.initialGold;
    this.save();
    return run;
  }
  stage(run: RunState, node = run.route?.currentMapNodeId): StageDefinition {
    const scene =
      run.stage === 1 && node === "1:east"
        ? decisionForestRoute
        : decisionScenes[Math.min(2, run.stage)];
    return {
      ...routeStage({ ...run, rewardVersion: "basic" }),
      name: scene.name,
      chapter: "三場戰術試玩",
      terrain: scene.terrain,
      highlandId: undefined,
      enemies: structuredClone(scene.enemies),
      hint: scene.hint,
    };
  }
  setup(run: RunState) {
    const stage = this.stage(run);
    const base = battleSetup({ ...run, rewardVersion: "basic" });
    return {
      ...base,
      terrain: stage.terrain,
      highlandId: undefined,
      enemies: stage.enemies,
      seed: this.seed + run.stage,
      enemyDeployment: {
        centerX: (base.world?.width ?? expeditionBalance.width) / 2,
      },
    };
  }
  rememberPreparation(progress: ExpeditionSave): void {
    if (progress.run?.phase !== "preparation") return;
    if (this.meta.checkpoint?.run?.stage !== progress.run.stage) {
      this.meta.checkpoint = structuredClone(progress);
      this.meta.draft = null;
      this.save();
    }
  }
  beforeBattle(progress: ExpeditionSave): void {
    this.meta.draft = structuredClone(progress);
    this.save();
  }
  attach(engine: BattleEngine): void {
    this.active = new DecisionBattleReport(engine);
  }
  sample(): void {
    this.active?.sample();
  }
  afterBattle(progress: ExpeditionSave): void {
    const run = progress.run!;
    if (!this.active || !run.result) return;
    const report = this.active.finish(
      run.stage,
      this.stage(run).name,
      Math.max(
        0,
        (this.meta.checkpoint?.run?.gold ?? 0) -
          (this.meta.draft?.run?.gold ?? 0),
      ),
      run.result.recoveredRosterIds?.length ?? 0,
    );
    this.meta.reports = this.meta.reports.filter((r) => r.round !== run.stage);
    this.meta.reports.push(report);
    this.active = null;
    this.save();
  }
  allowsRoute(run: RunState, node: string): boolean {
    return (
      run.stage === 1 && (R.routeNodes as readonly string[]).includes(node)
    );
  }
  afterReward(progress: ExpeditionSave): void {
    const run = progress.run!;
    if (run.stage === 2) {
      enterRoute(run, "2:center");
      this.rememberPreparation(progress);
    }
  }
  restore(rebuild: boolean): ExpeditionSave | null {
    const p = rebuild ? this.meta.checkpoint : this.meta.draft;
    if (!p?.run) return null;
    const restored = migrateExpeditionSave(p, true, this.rewardPolicy);
    restored.run!.phase = "preparation";
    this.active = null;
    this.meta.feedback = null;
    if (!this.blocked) this.notice = "";
    this.meta.reports = this.meta.reports.filter(
      (r) => r.round < restored.run!.stage,
    );
    this.save();
    return restored;
  }
  recordFeedback(
    progress: ExpeditionSave,
    feedback: DecisionFeedback,
  ): boolean {
    if (!this.view(progress)?.complete || !this.validFeedback(feedback)) {
      this.notice = "請填寫重打意願、最有感的選擇及下次配兵。";
      return false;
    }
    this.meta.feedback = {
      replay: feedback.replay,
      choice: feedback.choice.trim(),
      next: feedback.next.trim(),
    };
    this.notice = "真人試玩記錄已儲存；尚待人工評估，不會自動擴充關卡。";
    this.save();
    return true;
  }
  view(progress: ExpeditionSave): DecisionView | null {
    const run = progress.run;
    if (!run) return null;
    const base =
      run.stage === 1 && run.route?.currentMapNodeId === "1:east"
        ? decisionForestRoute
        : decisionScenes[Math.min(2, run.stage)];
    return {
      round: run.stage,
      seed: this.seed,
      scene: this.stage(run),
      threat: base.threat,
      limit: base.limit,
      budget: this.meta.checkpoint?.run?.gold ?? run.gold,
      spent: Math.max(
        0,
        (this.meta.checkpoint?.run?.gold ?? run.gold) - run.gold,
      ),
      complete:
        run.stage === 2 &&
        run.phase === "result" &&
        new Set(this.meta.reports.map((r) => r.round)).size === 3,
      report: structuredClone(
        this.meta.reports.find((r) => r.round === run.stage) ?? null,
      ),
      reports: structuredClone(this.meta.reports),
      feedback: structuredClone(this.meta.feedback),
      notice: this.notice,
      routes: [
        {
          node: "1:west",
          name: decisionScenes[1].name,
          terrain: "plains",
          enemies: "騎兵 16、步兵 32、弓兵 32",
          hint: decisionScenes[1].hint,
        },
        {
          node: "1:east",
          name: decisionForestRoute.name,
          terrain: "forest",
          enemies: "步兵 72、弓兵 12",
          hint: decisionForestRoute.hint,
        },
      ],
    };
  }
}

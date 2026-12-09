import { newProgress } from "../campaign/progress";
import { metaUpgrades, stages } from "../data/campaign";
import { heroes, expeditionBalance as B } from "../data/balance";
import {
  unitKinds,
  type ExpeditionSave,
  type MetaKey,
  type RunState,
} from "../model";
import { formations } from "../data/formations";
import { createRewardOffer } from "../campaign/rewards";
import { validateRunRewards } from "./reward-validation";
import { initialiseRegiments } from "../campaign/regiments";
import { initialiseRoute } from "../campaign/routes";
import { validateRegiments } from "./regiment-validation";
import { regimentLevels } from "../data/regiment-levels";

export interface StoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}
export const expeditionSaveKey = "tidefront.expedition.v3";

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function integer(value: unknown, maximum: number): value is number {
  return (
    Number.isInteger(value) && Number(value) >= 0 && Number(value) <= maximum
  );
}

// V2 stays in its original namespace. Unknown future V3 versions are never overwritten.
export function migrateExpeditionSave(
  input: unknown,
  recoverBattle = true,
  rewardPolicy?: import("../campaign/rewards").RewardPolicy,
): ExpeditionSave {
  if (
    !record(input) ||
    ![1, 2, 3, 4, 5, 6, 7].includes(input.version as number) ||
    !record(input.profile)
  )
    throw new Error("Unsupported expedition save");
  const value = structuredClone(input);
  if (value.version === 1) {
    const profile = value.profile as Record<string, unknown>;
    if (profile.completedRuns === undefined) profile.completedRuns = 0;
    if (profile.upgrades === undefined) profile.upgrades = {};
    if (record(profile.upgrades))
      for (const key of Object.keys(metaUpgrades)) {
        if (profile.upgrades[key] === undefined) profile.upgrades[key] = 0;
      }
    if (record(value.run)) {
      const run = value.run;
      if (run.selectedFormation === undefined)
        run.selectedFormation = "standard";
      if (run.bonuses === undefined) run.bonuses = {};
      if (record(run.bonuses))
        for (const key of ["health", "damage", "income"]) {
          if (run.bonuses[key] === undefined) run.bonuses[key] = 0;
        }
      if (Array.isArray(run.roster)) {
        for (const entry of run.roster)
          if (record(entry) && entry.wounded === undefined)
            entry.wounded = false;
        if (run.nextSoldierId === undefined)
          run.nextSoldierId =
            Math.max(
              -1,
              ...run.roster.map((entry) =>
                record(entry) ? Number(entry.id) : NaN,
              ),
            ) + 1;
      }
      if (run.result === undefined && run.phase !== "result") run.result = null;
      if (run.banked === undefined)
        run.banked =
          run.phase === "result" &&
          record(run.result) &&
          (!run.result.victory || run.stage === stages.length - 1);
    }
    value.version = 2;
  }
  if (!record(value.profile)) throw new Error("Invalid profile");
  const profile = value.profile;
  if (
    !integer(profile.points, 1e9) ||
    !integer(profile.completedRuns, 1e7) ||
    !record(profile.upgrades)
  )
    throw new Error("Invalid profile");
  for (const key of Object.keys(metaUpgrades) as MetaKey[]) {
    if (!integer(profile.upgrades[key], metaUpgrades[key].cap))
      throw new Error("Invalid meta upgrade");
  }
  if (value.run !== null) {
    const run = value.run;
    if (
      !record(run) ||
      typeof run.id !== "string" ||
      !run.id.length ||
      typeof run.hero !== "string" ||
      !Object.hasOwn(heroes, run.hero) ||
      typeof run.selectedFormation !== "string" ||
      !Object.hasOwn(formations, run.selectedFormation) ||
      !integer(run.stage, stages.length - 1) ||
      !integer(run.gold, 1e9) ||
      !integer(run.nextSoldierId, 1e9) ||
      !Array.isArray(run.roster) ||
      (run.roster.length < 1 &&
        !Array.isArray(run.regiments) &&
        run.phase !== "preparation" &&
        run.phase !== "result") ||
      run.roster.length > B.armyCap ||
      !["preparation", "battle", "result", "reward", "map"].includes(
        String(run.phase),
      ) ||
      typeof run.banked !== "boolean" ||
      !record(run.bonuses)
    )
      throw new Error("Invalid expedition");
    const ids = new Set<number>();
    for (const entry of run.roster) {
      if (
        !record(entry) ||
        !integer(entry.id, 1e9) ||
        typeof entry.kind !== "string" ||
        !unitKinds.includes(entry.kind as (typeof unitKinds)[number]) ||
        typeof entry.wounded !== "boolean" ||
        ids.has(entry.id) ||
        entry.id >= run.nextSoldierId
      )
        throw new Error("Invalid roster");
      ids.add(entry.id);
    }
    for (const key of ["health", "damage", "income"]) {
      const bonus = run.bonuses[key];
      if (
        typeof bonus !== "number" ||
        !Number.isFinite(bonus) ||
        bonus < 0 ||
        bonus > 1
      )
        throw new Error("Invalid bonuses");
    }
    if (run.phase === "result" || run.phase === "reward") {
      const r = run.result;
      if (
        !record(r) ||
        typeof r.victory !== "boolean" ||
        !["victory", "wipe", "timeout", "retired"].includes(String(r.reason)) ||
        !integer(r.kills, B.capacity) ||
        !integer(r.casualties, B.armyCap) ||
        !integer(r.gold, 1e9) ||
        !integer(r.points, 1e9) ||
        !Array.isArray(r.deadRosterIds) ||
        r.deadRosterIds.some((id) => !integer(id, 1e9)) ||
        typeof r.seconds !== "number" ||
        !Number.isFinite(r.seconds) ||
        r.seconds < 0 ||
        r.victory !== (r.reason === "victory") ||
        r.deadRosterIds.some((id) =>
          Number(value.version) < 6 || !Array.isArray(run.regiments)
            ? !ids.has(id as number)
            : (ids.has(id as number) &&
                !(
                  Number(value.version) >= 7 &&
                  Array.isArray(r.recoveredRosterIds) &&
                  r.recoveredRosterIds.includes(id)
                )) ||
              Number(id) >= Number(run.nextSoldierId),
        ) ||
        r.casualties !== r.deadRosterIds.length ||
        new Set(r.deadRosterIds).size !== r.deadRosterIds.length ||
        run.banked !== (!r.victory || run.stage === stages.length - 1)
      )
        throw new Error("Invalid result");
    } else if (run.result !== null || run.banked)
      throw new Error("Invalid run phase");
    if (value.version === 2) {
      if (run.phase === "reward") throw new Error("Invalid legacy phase");
      run.runUpgrades = {};
      run.rewardHistory = [];
      run.rewardStartStage = run.stage;
      run.pendingOffer =
        run.phase === "result" &&
        (run.result as { victory: boolean }).victory &&
        !run.banked
          ? createRewardOffer(run as unknown as RunState)
          : null;
    }
    if (Number(value.version) < 4) {
      if (run.phase === "map") throw new Error("Invalid legacy map phase");
      run.rewardVersion = "legacy";
      initialiseRegiments(run as unknown as RunState);
      initialiseRoute(run as unknown as RunState);
    }
    if (Number(value.version) < 5 && Array.isArray(run.regiments)) {
      for (const g of run.regiments)
        if (record(g) && Array.isArray(g.memberSoldierIds)) {
          const level = Number(g.level) as 1 | 2 | 3;
          if (!regimentLevels[level])
            throw new Error("Invalid legacy regiment level");
          g.killCount = regimentLevels[level].minimumKills;
          g.capacity = Math.max(
            10,
            Math.min(50, Math.ceil(g.memberSoldierIds.length / 5) * 5),
          );
        }
    }
    if (Number(value.version) < 6 && Array.isArray(run.regiments)) {
      const migrated = run as unknown as RunState;
      for (const g of migrated.regiments!) {
        // Versions before six have no dedicated leader. Preserve all ordinary IDs.
        if (g.leaderId === undefined) g.leaderId = migrated.nextSoldierId++;
      }
      const dead = new Set(migrated.result?.deadRosterIds ?? []);
      for (const g of migrated.regiments!) {
        const row = migrated.result?.regimentProgress?.find(
          (r) => r.regimentId === g.regimentId,
        );
        if (row) row.deployedMembers = g.memberSoldierIds.length;
        g.memberSoldierIds = g.memberSoldierIds.filter((id) => !dead.has(id));
      }
      migrated.roster = migrated.roster.filter((s) => !dead.has(s.id));
    }
    if (
      Array.isArray(run.regiments) &&
      record(run.result) &&
      Array.isArray(run.result.deadRosterIds) &&
      run.regiments.some(
        (g) =>
          record(g) &&
          (run.result as Record<string, unknown>).deadRosterIds instanceof
            Array &&
          (
            (run.result as Record<string, unknown>).deadRosterIds as unknown[]
          ).includes(g.leaderId),
      )
    )
      throw new Error("Leader recorded as ordinary casualty");
    if (
      Number(value.version) < 7 &&
      record(run.result) &&
      Array.isArray(run.regiments)
    )
      run.result.recoveredRosterIds = [];
    if (record(run.result) && run.result.recoveredRosterIds !== undefined) {
      const recovered = run.result.recoveredRosterIds;
      if (
        !Array.isArray(recovered) ||
        new Set(recovered).size !== recovered.length ||
        recovered.some(
          (id) =>
            !integer(id, 1e9) ||
            !ids.has(id) ||
            !(run.result as { deadRosterIds: number[] }).deadRosterIds.includes(
              id,
            ),
        )
      )
        throw new Error("Invalid recovered casualties");
    }
    validateRegiments(run as unknown as RunState);
    validateRunRewards(run as unknown as RunState, rewardPolicy);
  }
  value.version = 7;
  const save = structuredClone(value) as unknown as ExpeditionSave;
  // Reloading an interrupted battle retries the same deployment; no settlement or rewards occurred.
  if (recoverBattle && save.run?.phase === "battle")
    save.run.phase = "preparation";
  return save;
}
export class SaveRepository {
  warning = "";
  private blocked = false;
  constructor(
    private readonly storage: StoragePort,
    private readonly rewardPolicy?: import("../campaign/rewards").RewardPolicy,
  ) {}
  load(): ExpeditionSave {
    try {
      const raw = this.storage.getItem(expeditionSaveKey);
      return raw
        ? migrateExpeditionSave(JSON.parse(raw), true, this.rewardPolicy)
        : newProgress();
    } catch {
      this.blocked = true;
      this.warning = "存檔無法讀取。本次以暫存模式進行，原存檔未覆蓋。";
      return newProgress();
    }
  }
  save(progress: ExpeditionSave): boolean {
    if (this.blocked) return false;
    try {
      migrateExpeditionSave(progress, false, this.rewardPolicy);
      this.storage.setItem(expeditionSaveKey, JSON.stringify(progress));
      this.warning = "";
      return true;
    } catch {
      this.warning = "儲存空間無法使用，重新整理可能遺失本次進度。";
      return false;
    }
  }
}

import type { CampaignState } from "../app/game-types";
import { balance } from "../data/balance";
import { migrateCampaign } from "./save-migrations";

const SAVE_KEY = "tidefront-v2-save";

export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class SaveStore {
  constructor(private readonly storage: StorageAdapter = window.localStorage) {}

  has(): boolean {
    return this.storage.getItem(SAVE_KEY) !== null;
  }

  save(campaign: CampaignState): void {
    const now = new Date().toISOString();
    const payload = {
      saveVersion: balance.saveVersion,
      createdAt: now,
      updatedAt: now,
      campaign: { ...campaign, saveVersion: balance.saveVersion }
    };
    this.storage.setItem(SAVE_KEY, JSON.stringify(payload));
  }

  load(): CampaignState | null {
    const raw = this.storage.getItem(SAVE_KEY);
    if (!raw) return null;
    let parsed: { saveVersion?: number; campaign?: Partial<CampaignState> };
    try {
      parsed = JSON.parse(raw) as typeof parsed;
    } catch {
      throw new Error("存檔格式損壞，無法讀取。");
    }
    if (!parsed.saveVersion || !parsed.campaign) throw new Error("存檔缺少版本或戰役資料。");
    return migrateCampaign(parsed.saveVersion, parsed.campaign);
  }

  clear(): void {
    this.storage.removeItem(SAVE_KEY);
  }

  export(campaign: CampaignState): string {
    return JSON.stringify({ saveVersion: balance.saveVersion, campaign }, null, 2);
  }
}

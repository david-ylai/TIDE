import { describe, expect, it } from "vitest";
import { createDefaultCampaign } from "../src/app/game-state";
import { SaveStore, type StorageAdapter } from "../src/infrastructure/save-store";

describe("SaveStore", () => {
  it("persists and reloads the exact campaign roster", () => {
    const storage = new MemoryStorage();
    const store = new SaveStore(storage);
    const campaign = createDefaultCampaign();
    campaign.armyRoster = { swordsman: 31, phalanx: 7, archer: 9 };
    store.save(campaign);
    expect(store.has()).toBe(true);
    expect(store.load()?.armyRoster).toEqual(campaign.armyRoster);
  });

  it("migrates a version 2 campaign without replacing its roster", () => {
    const storage = new MemoryStorage();
    const legacy = createDefaultCampaign();
    legacy.armyRoster = { swordsman: 8, phalanx: 2, archer: 1 };
    storage.setItem("tidefront-v2-save", JSON.stringify({ saveVersion: 2, campaign: legacy }));
    const loaded = new SaveStore(storage).load();
    expect(loaded?.saveVersion).toBe(4);
    expect(loaded?.armyRoster).toEqual({ swordsman: 8, phalanx: 2, archer: 1 });
    expect(loaded?.processedBattleIds).toEqual([]);
  });

  it("migrates an active version 3 victory recruitment session", () => {
    const storage = new MemoryStorage();
    const legacy = {
      ...createDefaultCampaign(),
      recruitmentSession: {
        stageIndex: 2,
        victoryBattleId: "legacy-victory",
        beforeRecruitmentRoster: { swordsman: 24, phalanx: 2, archer: 3 },
        recruited: { swordsman: 1, phalanx: 0, archer: 0 },
        goldAtStart: 50,
        goldSpent: 10
      }
    };
    storage.setItem("tidefront-v2-save", JSON.stringify({ saveVersion: 3, campaign: legacy }));
    const loaded = new SaveStore(storage).load();
    expect(loaded?.saveVersion).toBe(4);
    expect(loaded?.recruitmentSession?.sourceBattleId).toBe("legacy-victory");
    expect(loaded?.recruitmentSession?.outcome).toBe("player");
  });

  it("reports corrupted save JSON", () => {
    const storage = new MemoryStorage();
    storage.setItem("tidefront-v2-save", "not-json");
    expect(() => new SaveStore(storage).load()).toThrow("存檔格式損壞");
  });
});

class MemoryStorage implements StorageAdapter {
  private readonly data = new Map<string, string>();

  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }
}

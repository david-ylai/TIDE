import { describe, expect, it } from "vitest";
import { SoldierStore } from "../src/army/soldier-store";

describe("SoldierStore", () => {
  it("creates 800 soldiers and tracks alive count", () => {
    const store = new SoldierStore(8);
    const offsets = Array.from({ length: 800 }, () => ({ x: 0, y: 0 }));
    store.createBatch(1, 0, "player", 800, 100, 100, offsets);
    expect(store.createdCount).toBe(800);
    expect(store.getAliveCount()).toBe(800);
    expect(store.capacity).toBeGreaterThanOrEqual(800);
  });

  it("expands without losing data and marks deaths", () => {
    const store = new SoldierStore(2);
    const ids = store.createBatch(1, 0, "player", 2000, 0, 0, Array.from({ length: 2000 }, () => ({ x: 1, y: 1 })));
    store.markBatchDead(ids.slice(0, 250));
    expect(store.getAliveCount()).toBe(1750);
    expect(store.positionsX[1999]).toBe(1);
  });
});

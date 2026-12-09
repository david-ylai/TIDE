import { describe, expect, it, vi } from "vitest";
import {
  newProgress,
  newRegimentRun,
} from "../src/expedition/campaign/progress";
import { addRegimentMembers } from "../src/expedition/campaign/regiments";
import {
  regimentBoard,
  regimentSelection,
} from "../src/expedition/ui/regiment-view";
import {
  boardLayout,
  resizeBoardCell,
} from "../src/expedition/ui/board-layout";
import {
  regimentPreviewMembers,
  drawRegimentPreview,
  regimentPreviewSize,
} from "../src/expedition/rendering/regiment-preview";
import type { UnitFrameCache } from "../src/expedition/rendering/unit-cache";
import { unitKinds } from "../src/expedition/model";
import type { Regiment } from "../src/expedition/regiment-model";
import { troops } from "../src/expedition/data/balance";

describe("Army-board preview, not aggregate portraits", () => {
  const cases = unitKinds.flatMap((kind) =>
    [1, 2, 3].flatMap((level) =>
      [10, 30, 50].map((count) => ({ kind, level, count })),
    ),
  );
  it.each(cases)(
    "$kind rank $level draws 1+$count unique, legible, unclipped bodies",
    ({ kind, level, count }) => {
      const g: Regiment = {
        regimentId: "regiment-0",
        leaderId: 1000,
        kind,
        name: "test",
        level,
        killCount: 0,
        capacity: 50,
        slotIndex: 0,
        memberSoldierIds: Array.from({ length: count }, (_, i) => i),
        investedGold: 0,
      };
      const members = regimentPreviewMembers(g);
      expect(members).toHaveLength(count + 1);
      expect(members[0].leader).toBe(true);
      expect(members[0].scale / members[1].scale).toBeGreaterThanOrEqual(1.3);
      expect(new Set(members.map((m) => m.id)).size).toBe(count + 1);
      expect(new Set(members.map((m) => m.x + "," + m.y)).size).toBe(count + 1);
      for (const m of members) {
        expect(m.tier).toBe(level);
        expect(m.x - 13 * m.scale).toBeGreaterThanOrEqual(0);
        expect(m.x + 13 * m.scale).toBeLessThanOrEqual(regimentPreviewSize);
        expect(m.y - 23 * m.scale).toBeGreaterThanOrEqual(0);
        expect(m.y + 11 * m.scale).toBeLessThanOrEqual(regimentPreviewSize);
        if (!m.leader) expect(m.y).toBeGreaterThan(members[0].y);
      }
      const drawImage = vi.fn(),
        get = vi.fn((...args: unknown[]) => ({ tier: args[6] }));
      const ctx = {
        clearRect: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        scale: vi.fn(),
        drawImage,
      };
      const canvas = {
        width: 256,
        height: 256,
        dataset: {},
        getContext: () => ctx,
      };
      drawRegimentPreview(canvas as unknown as HTMLCanvasElement, g, {
        get,
      } as unknown as UnitFrameCache);
      expect(drawImage).toHaveBeenCalledTimes(count + 1);
      expect(get.mock.calls.every((args) => args[6] === level)).toBe(true);
      expect(get.mock.calls.filter((args) => args[7] === true)).toHaveLength(1);
      expect(canvas.dataset).toEqual({ drawn: String(count + 1) });
    },
  );

  it("keeps zoom UI-only, bounded and resettable", () => {
    expect(resizeBoardCell(boardLayout.defaultCell, "in")).toBe(
      boardLayout.defaultCell + boardLayout.step,
    );
    expect(resizeBoardCell(boardLayout.minCell, "out")).toBe(
      boardLayout.minCell,
    );
    expect(resizeBoardCell(boardLayout.maxCell, "in")).toBe(
      boardLayout.maxCell,
    );
    expect(resizeBoardCell(240, "reset")).toBe(boardLayout.defaultCell);
    expect(resizeBoardCell(192, "unknown")).toBe(192);
  });

  it("keeps fifty slots with leader portraits and moves prices to the contextual command", () => {
    const run = newRegimentRun(newProgress().profile, "warrior", "army-board");
    const before = structuredClone(run);
    const html = regimentBoard(run, undefined, "all");
    expect(html.match(/role="gridcell"/g)).toHaveLength(50);
    expect(html).toContain('data-board-wing="all"');
    expect(html).toContain("--board-cell:128px");
    expect(html.match(/data-action="board-zoom"/g)).toHaveLength(3);
    expect(regimentSelection(run, run.regiments![0].regimentId)).toContain(
      "+5<span>· " + troops.infantry.cost * 5 + "金</span>",
    );
    expect(html).not.toMatch(/class="tf-regiment-cell[^"]*selected/);
    const chosenEmpty = regimentBoard(
      run,
      undefined,
      "all",
      boardLayout.defaultCell,
      6,
    );
    expect(chosenEmpty.match(/ selected-empty/g)).toHaveLength(1);
    expect(chosenEmpty).toContain('data-board-slot="6"');
    expect(html).not.toContain("農夫裝");
    expect(html).not.toContain("盔甲裝");
    expect(html).not.toContain("已滿編");
    expect(html).not.toContain("<small>");
    expect(run).toEqual(before);
    run.gold = 10000;
    const g = run.regiments![0];
    while (g.memberSoldierIds.length < 50)
      addRegimentMembers(run, g.regimentId);
    expect(regimentSelection(run, g.regimentId)).toMatch(
      /disabled[^>]*title="普通士兵已達50人"[^>]*>滿編<\/button>/,
    );
  });
});

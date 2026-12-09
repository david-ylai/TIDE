import { describe, it, expect } from "vitest";
import {
  newProgress,
  newRegimentRun,
} from "../src/expedition/campaign/progress";
import {
  reinforceRegiment,
  expandRegiment,
} from "../src/expedition/campaign/regiments";
import {
  regimentBoard,
  regimentPanel,
  regimentSelection,
} from "../src/expedition/ui/regiment-view";

describe("Regiment UI contracts", () => {
  it("keeps all fifty cells with leader, stars and count; contextual actions stay outside the cells", () => {
    const run = newRegimentRun(newProgress().profile, "warrior", "ui-board");
    const board = regimentBoard(run);
    expect(board.match(/role="gridcell"/g)).toHaveLength(50);
    expect(board.match(/data-leader-portrait=/g)).toHaveLength(3);
    expect(board.match(/class="tf-regiment-stars"/g)).toHaveLength(3);
    expect(board.match(/class="tf-regiment-manpower"/g)).toHaveLength(3);
    expect(board).not.toContain('data-action="regiment-add"');
    expect(board).not.toContain('class="tf-kill-progress"');
    expect(board).not.toContain('data-action="regiment-reinforce"');
    expect(board).not.toContain("下級需");
    expect(board.match(/class="tf-regiment-cell locked/g)).toHaveLength(44);
  });
  it("puts growth details in the selected panel, not on each card", () => {
    const run = newRegimentRun(newProgress().profile, "warrior", "ui-full");
    run.gold = 10000;
    const g = run.regiments![0];
    while (g.capacity < 50) expandRegiment(run, g.regimentId);
    reinforceRegiment(run, g.regimentId, 50);
    const panel = regimentSelection(run, g.regimentId);
    expect(panel).toContain("下級 15 殺");
    expect(panel).not.toContain("data-count=");
    expect(panel).toContain(">滿編</button>");
    expect(regimentBoard(run)).not.toContain("滿編");
    expect(regimentBoard(run)).not.toContain("regiment-upgrade");
  });
  it("offers all four recruits directly without management tabs", () => {
    const run = newRegimentRun(newProgress().profile, "warrior", "ui-drawer");
    const panel = regimentPanel(run);
    expect(panel.match(/data-action="regiment-buy"/g)).toHaveLength(4);
    expect(panel).not.toContain('role="tab"');
    expect(panel).not.toContain("補員");
    expect(regimentBoard(run, undefined, "right")).toContain(
      'data-board-wing="right"',
    );
  });
});

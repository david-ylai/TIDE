import { describe, expect, it } from "vitest";
import { createDefaultCampaign, createDefaultUi } from "../src/app/game-state";
import { BattleEngine } from "../src/battle/battle-engine";
import { stages } from "../src/data/stages";
import { renderGameShell } from "../src/ui/game-shell";
import { renderBattleScreen } from "../src/ui/screens/battle-screen";
import { renderHeroSelectScreen } from "../src/ui/screens/hero-select-screen";
import { renderPreparationScreen } from "../src/ui/screens/preparation-screen";

describe("Task 02 UI structure", () => {
  it("uses one fullscreen canvas shell instead of permanent three-column panels", () => {
    const html = renderGameShell({ phase: "MAIN_MENU", content: "<main>menu</main>" });
    expect(html).toContain("game-shell");
    expect(html).toContain("battleCanvas");
    expect(html).not.toContain("side-panel");
    expect(html).not.toContain("debug-overlay");
  });

  it("renders hero preview cards and an explicit confirmation action", () => {
    const html = renderHeroSelectScreen(createDefaultUi());
    expect(html.match(/data-hero-preview=/g)).toHaveLength(3);
    expect(html).toContain("data-action=\"confirm-hero\"");
  });

  it("offers prebattle formations and compact battle-time formation switching", () => {
    const campaign = createDefaultCampaign();
    campaign.selectedHeroId = "warrior";
    const ui = createDefaultUi();
    ui.currentScreen = "PREPARATION";
    const preparation = renderPreparationScreen(campaign, ui, stages[0]);
    expect(preparation.match(/data-formation=/g)).toHaveLength(4);
    const engine = new BattleEngine(campaign, stages[0], "standard");
    const battle = renderBattleScreen(campaign, ui, engine.battle, "BATTLE");
    expect(battle).toContain("top-battle-hud");
    expect(battle).toContain("bottom-command-bar");
    expect(battle).toContain('data-formation="standard"');
    expect(battle).toContain('data-formation="shieldwall"');
    expect(battle).toContain('data-formation="protect"');
  });
});

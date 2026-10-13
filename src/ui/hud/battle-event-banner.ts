import type { BattleState } from "../../app/game-types";

export function renderBattleEventBanner(battle: BattleState): string {
  const text = visibleBannerText(battle);
  return `<div class="battle-event-banner ${text ? "visible" : ""}" data-battle-banner>${text ?? ""}</div>`;
}

export function updateBattleEventBanner(root: HTMLElement, battle: BattleState): void {
  const banner = root.querySelector<HTMLElement>("[data-battle-banner]");
  if (!banner) return;
  const text = visibleBannerText(battle) ?? "";
  banner.textContent = text;
  banner.classList.toggle("visible", Boolean(text));
}

function visibleBannerText(battle: BattleState): string | null {
  const presentation = battle.presentation;
  if (presentation?.bannerText) return presentation.bannerText;
  if (presentation?.phase === "ROUT") return presentation.routingSide === "player" ? "我方士氣崩潰" : "敵軍士氣崩潰";
  return null;
}

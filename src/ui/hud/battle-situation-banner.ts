import type { BattleState } from "../../app/game-types";
import { battleSituationLabels } from "../../data/localization/zh-TW";

export function renderBattleSituationBanner(battle: BattleState): string {
  const cue = battle.presentation?.situationCue;
  const label = cue ? battleSituationLabels[cue] : null;
  return `
    <div class="battle-situation-banner ${label ? "visible" : ""}" data-battle-situation role="status">
      <span data-situation-icon>${label?.icon ?? ""}</span>
      <div>
        <strong data-situation-title>${label?.title ?? ""}</strong>
        <small data-situation-recommendation>${label?.recommendation ?? ""}</small>
      </div>
    </div>
  `;
}

export function updateBattleSituationBanner(root: HTMLElement, battle: BattleState): void {
  const banner = root.querySelector<HTMLElement>("[data-battle-situation]");
  if (!banner) return;
  const cue = battle.presentation?.situationCue;
  const label = cue ? battleSituationLabels[cue] : null;
  setText(banner, "[data-situation-icon]", label?.icon ?? "");
  setText(banner, "[data-situation-title]", label?.title ?? "");
  setText(banner, "[data-situation-recommendation]", label?.recommendation ?? "");
  banner.classList.toggle("visible", Boolean(label));
}

function setText(root: HTMLElement, selector: string, value: string): void {
  const element = root.querySelector<HTMLElement>(selector);
  if (element) element.textContent = value;
}

import type { UIState } from "../../app/game-types";
import { heroes } from "../../data/heroes";
import { renderHeroCard } from "../components/hero-card";

export function renderHeroSelectScreen(ui: UIState): string {
  const selected = heroes.find(hero => hero.id === ui.heroPreviewId) ?? heroes[0];
  return `
    <main class="screen-layer hero-select-screen">
      <header class="screen-title"><span>戰役開始</span><h1>選擇英雄</h1><p>英雄會親自帶隊上陣，技能與被動將影響整支軍團。</p></header>
      <div class="hero-card-grid">${heroes.map(hero => renderHeroCard(hero, hero.id === selected.id)).join("")}</div>
      <footer class="hero-confirm-bar">
        <div><b>${selected.name}</b><span>${selected.passive.description}</span></div>
        <button class="game-button primary" data-action="confirm-hero" data-hero="${selected.id}">由此英雄領軍 <span>→</span></button>
      </footer>
    </main>
  `;
}

import type { HeroData } from "../../app/game-types";

export function renderHeroCard(hero: HeroData, selected: boolean): string {
  return `
    <button class="hero-card ${selected ? "selected" : ""}" data-hero-preview="${hero.id}" aria-pressed="${selected}">
      <span class="hero-portrait role-${hero.roleType}" aria-hidden="true"><i></i><b></b></span>
      <span class="hero-card-copy">
        <strong>${hero.name}</strong>
        <em>${hero.role}</em>
        <small>${hero.description}</small>
      </span>
      <span class="hero-skill-tag">${hero.activeSkill.name}</span>
    </button>
  `;
}

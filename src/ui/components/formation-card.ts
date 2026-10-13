import type { UIState } from "../../app/game-types";
import { formations } from "../../data/formations";

export function renderFormationPicker(ui: UIState, compact = false): string {
  return `
    <section class="formation-picker ${compact ? "compact" : ""}" aria-label="陣型選擇">
      <div class="section-heading"><span>軍團陣型</span><strong>${selectedFormationName(ui.selectedFormationId)}</strong></div>
      <div class="formation-options">
        ${formations.map(formation => `
          <button class="formation-option ${ui.selectedFormationId === formation.id ? "active" : ""}" data-formation="${formation.id}" aria-pressed="${ui.selectedFormationId === formation.id}" title="${formation.description}">
            ${formationDiagram(formation.id)}
            <span>${shortName(formation.id)}</span>
          </button>
        `).join("")}
      </div>
      ${compact ? "" : `<p>${formations.find(item => item.id === ui.selectedFormationId)?.description ?? ""}</p>`}
    </section>
  `;
}

export function renderFormationBadge(formationId: string): string {
  return `<span class="formation-badge">${formationDiagram(formationId)}<b>${selectedFormationName(formationId)}</b></span>`;
}

export function formationDiagram(id: string): string {
  const layout: Record<string, string[]> = {
    standard: ["p p p", "s s s", "a a a"],
    shieldwall: ["p p p p", "s s", "a a"],
    protect: ["p p p", "s a a s", "a a"],
    wide: ["s p p s", "s s s s", "a a a a"]
  };
  const rows = layout[id] ?? layout.standard;
  return `<span class="formation-diagram" aria-hidden="true">${rows.map(row => `<i>${row.split(" ").map(marker => `<b class="marker-${marker}"></b>`).join("")}</i>`).join("")}</span>`;
}

function selectedFormationName(id: string): string {
  return formations.find(item => item.id === id)?.name ?? formations[0].name;
}

function shortName(id: string): string {
  if (id === "shieldwall") return "盾牆";
  if (id === "protect") return "護弓";
  if (id === "wide") return "寬陣";
  return "標準";
}

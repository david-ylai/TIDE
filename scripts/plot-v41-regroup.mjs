import { readFileSync, writeFileSync } from "node:fs";
import { URL } from "node:url";

function trace(name) {
  const path = new URL(`../docs/dev-control/evidence/${name}`, import.meta.url);
  const line = readFileSync(path, "utf8").split(/\r?\n/).find(value => value.startsWith("V41_TRACE_R023_BLOCK "));
  if (!line) throw new Error(`Missing R023 trace in ${name}`);
  return JSON.parse(line.slice("V41_TRACE_R023_BLOCK ".length));
}

const original = trace("V41-motion-failures-before.stdout.txt");
const repaired = trace("V41-movement-after.stdout.txt");
const release = 29;
const rejoin = repaired.find(p => p.tick >= release && p.slotError <= 8 && p.behind === 0);
const left = 76, top = 90, width = 594, height = 243;
const x = tick => left + width * tick / 140;
const y = lag => top + height * (1 - lag / 70);
const fmt = n => n.toFixed(2);
const path = rows => rows.map((p, i) => `${i ? "L" : "M"}${fmt(x(p.tick))},${fmt(y(p.slotError))}`).join(" ");
const grid = [0, 10, 20, 30, 40, 50, 60, 70].map(lag =>
  `<path d="M${left} ${fmt(y(lag))}h${width}" stroke="#dbe2e6"/><text x="64" y="${fmt(y(lag) + 4)}" text-anchor="end">${lag}</text>`).join("\n");
const ticks = [0, 20, 40, 60, 80, 100, 120, 140].map(tick =>
  `<text x="${fmt(x(tick))}" y="352" text-anchor="middle">${tick}</text>`).join("\n");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" role="img" aria-labelledby="title detail">
  <title id="title">R023: slot error after temporary obstruction</title>
  <desc id="detail">Recorded simulation ticks compare the original pace with V4.1 regrouping. The unit is released on tick ${release} and rejoins on tick ${rejoin.tick}.</desc>
  <rect width="720" height="420" fill="#f7fafb"/>
  <g fill="#253740" font-family="system-ui, sans-serif" font-size="13">
    <text x="36" y="38" font-size="23" font-weight="700">R023 · Rear soldier regrouping</text>
    <text x="36" y="64">Slot error in world units · same 20 Hz fixture</text>
    ${grid}
    <path d="M${left} ${fmt(y(8))}h${width}" stroke="#687d86" stroke-dasharray="3 4"/>
    <path d="M${fmt(x(release))} ${top}v${height}" stroke="#687d86" stroke-dasharray="4 4"/>
    <text x="${fmt(x(release) - 9)}" y="107" text-anchor="end">Release · 29</text>
    <path d="${path(original)}" fill="none" stroke="#a34425" stroke-width="3"/>
    <path d="${path(repaired)}" fill="none" stroke="#147268" stroke-width="3"/>
    <circle cx="${fmt(x(rejoin.tick))}" cy="${fmt(y(rejoin.slotError))}" r="5" fill="#147268"/>
    <text x="${fmt(x(rejoin.tick) + 10)}" y="${fmt(y(rejoin.slotError) - 11)}">Rejoined · ${rejoin.tick}</text>
    ${ticks}
    <text x="670" y="374" text-anchor="end">Simulation tick</text>
    <path d="M76 392h24" stroke="#a34425" stroke-width="3"/><text x="110" y="397">V4.0 pace</text>
    <path d="M235 392h24" stroke="#147268" stroke-width="3"/><text x="269" y="397">V4.1 catch-up window</text>
  </g>
</svg>
`;
writeFileSync(new URL("../docs/dev-control/evidence/V41-R023-regroup.svg", import.meta.url), svg);

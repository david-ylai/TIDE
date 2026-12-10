import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const [input, output] = process.argv.slice(2);
const line = readFileSync(input, "utf8").split(/\r?\n/).find(row => row.startsWith("V41B_R026 "));
if (!line) throw new Error("R026 trajectory missing from test output");
const { old, now } = JSON.parse(line.slice("V41B_R026 ".length));
const ox = 333, oy = 397, scale = 0.93;
const x = value => (value - ox) * scale;
const y = value => (value - oy) * scale;
const colors = ["#17658a", "#8a3f5d"];
function panel(data, title, offset) {
  const paths = colors.map((color, i) => {
    const points = data.trace.map(frame => frame.sample[i]);
    const marks = points.filter((_, j) => j % 6 === 0);
    return `<polyline points="${points.map(p => `${x(p.x).toFixed(2)},${y(p.y).toFixed(2)}`).join(" ")}"
      fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
      ${marks.map(p => `<circle cx="${x(p.x)}" cy="${y(p.y)}" r="2.2" fill="${color}"/>`).join("")}
      <circle cx="${x(points[0].x)}" cy="${y(points[0].y)}" r="5" fill="${color}"/>`;
  }).join("");
  return `<g transform="translate(${offset} 56)">
    <text x="0" y="-13" font-weight="700">${title}</text>
    <rect width="270" height="270" fill="#f4f3eb" stroke="#bcb6ac"/>
    <rect x="${x(397)}" y="${y(493)}" width="${166 * scale}" height="${61 * scale}" fill="#827b70"/>
    <text x="${x(480)}" y="${y(526)}" text-anchor="middle" fill="#fff">Obstacle</text>
    ${paths}
  </g>`;
}
writeFileSync(output, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 596 365" role="img" aria-labelledby="title">
  <title id="title">Actual formation anchor trajectories before and after shared obstacle routing</title>
  <rect width="596" height="365" fill="#fff"/>
  <g font-family="system-ui,sans-serif" font-size="13" fill="#242323">
    <text x="18" y="23" font-size="17" font-weight="700">R026 | Formation paths, from deployment to contact</text>
    ${panel(old, "V4.1 first batch: local waypoint", 18)}
    ${panel(now, "V4.1 second batch: shared routes", 308)}
    <text x="18" y="350">Solid dots start each path. Small dots mark every 30 simulation ticks.</text>
  </g>
</svg>\n`);

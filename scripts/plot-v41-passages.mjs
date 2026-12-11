import { readFileSync, writeFileSync } from "node:fs";
import process from "node:process";

const [input, output] = process.argv.slice(2);
const lines = readFileSync(input, "utf8").split(/\r?\n/);
const columns = lines.filter(line => line.startsWith("V41C_columns ")).map(line => JSON.parse(line.slice("V41C_columns ".length)));
if (columns.length !== 4) throw new Error("Expected all four narrow passage traces");
const colors = ["#17658a", "#9b572b", "#235e45", "#894264"];
const x = tick => 58 + 0.52 * tick;
const y = count => 281 - count * 8;
const ticks = [0, 200, 400, 600, 800, 1000, 1200];
const grid = ticks.map(t => `<path d="M${x(t)} 57 V281" stroke="#e4e6e3"/><text x="${x(t)}" y="302" text-anchor="middle">${t}</text>`).join("");
const heightGrid = [0, 5, 10, 15, 20, 25].map(n =>
  `<path d="M58 ${y(n)} H734" stroke="#e4e6e3"/><text x="48" y="${y(n) + 4}" text-anchor="end">${n}</text>`,
).join("");
const traces = columns.map((c, i) => {
  let path = `M${x(0)} ${y(0)}`;
  c.current.passed.forEach(([, tick], n) => { path += ` H${x(tick).toFixed(2)} V${y(n + 1)}`; });
  return `<path d="${path} H${x(1300)}" fill="none" stroke="${colors[i]}" stroke-width="2.1"/>
  <text x="${62 + i * 175}" y="354" fill="${colors[i]}" font-weight="650">${c.count}+1 / ${c.width} units${c.killed ? " / losses" : ""}</text>`;
}).join("");
writeFileSync(output, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 372" role="img" aria-labelledby="title">
  <title id="title">R033–R034 Actual soldiers clearing parallel-wall passages at 20 Hz</title>
  <rect width="760" height="372" fill="#fff"/>
  <g fill="#242323" font-family="system-ui,sans-serif" font-size="12">
    <text x="22" y="27" font-size="19" font-weight="700">R033 / R034 | Actual passage throughput</text>
    <text x="58" y="49">Roles across the far lip</text>
    ${grid}${heightGrid}${traces}
    <text x="396" y="326" text-anchor="middle">Simulation tick (20 Hz)</text>
  </g>
</svg>\n`);

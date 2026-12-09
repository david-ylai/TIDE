import { writeFileSync } from "node:fs";
import {
  decisionFixture,
  buyPlan,
  playDecision,
  advanceDecision,
} from "../tests/fixtures/decision-play";
import {
  addRegimentMembers,
  buyRegiment,
  moveRegiment,
} from "../src/expedition/campaign/regiments";
const rows = [];
for (const scene of [0, 1, 2])
  for (const plan of ["front", "flank", "pike"] as const) {
    const s = decisionFixture();
    const r = s.progress.run!;
    r.stage = scene;
    r.rewardStartStage = scene;
    r.route!.currentMapNodeId = `${scene}:center`;
    s.trial.rememberPreparation(s.progress);
    buyPlan(s, plan);
    const { report, status } = playDecision(s, "contact");
    rows.push({ scene, plan, status, ...report });
  }
for (const plan of ["base", "front", "flank", "pike"] as const)
  for (const timing of ["early", "contact"] as const) {
    const s = decisionFixture();
    if (plan !== "base") buyPlan(s, plan);
    const { report, status } = playDecision(s, timing);
    rows.push({ comparison: "skill", plan, timing, status, ...report });
  }
for (const [plan, card] of [
  ["front", "shield-cover"],
  ["pike", "steady-pike"],
  ["flank", "rider-reform"],
] as const) {
  const s = decisionFixture();
  buyPlan(s, plan);
  playDecision(s);
  advanceDecision(s, card);
  const { report } = playDecision(s, "contact");
  rows.push({ comparison: "next-battle-card", plan, card, ...report });
}
for (const spending of ["reinforce", "new-regiment"]) {
  const s = decisionFixture(),
    r = s.progress.run!,
    gold = r.gold;
  if (spending === "reinforce") {
    addRegimentMembers(r, r.regiments![0].regimentId);
    addRegimentMembers(r, r.regiments![0].regimentId);
  } else {
    buyRegiment(r, "infantry");
    moveRegiment(r, r.regiments!.at(-1)!.regimentId, 3);
  }
  const prepared = {
    spent: gold - r.gold,
    ordinary: r.roster.length,
    regiments: r.regiments!.length,
  };
  const { report } = playDecision(s, "contact");
  rows.push({ comparison: "equal-gold", spending, prepared, ...report });
}
writeFileSync(
  "docs/audit-data/decision-trials.json",
  JSON.stringify({ seed: 310031, rows }, null, 2),
);
for (const r of rows) console.info(JSON.stringify(r));

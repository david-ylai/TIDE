import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { test } from "node:test";
import { assessReviewImpact } from "./review-impact.mjs";
import { makeDashboard } from "./dashboard.mjs";
import { readWorkspace } from "./workspace.mjs";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const criterion = (report, id) =>
  report.tasks.flatMap((task) => task.criteria).find((row) => row.id === id);

function fixture(run) {
  const parent = join(repo, "scripts", "dev-control");
  const root = mkdtempSync(join(parent, ".test-impact-"));
  const git = (...args) => execFileSync("git", [
    "-c", "user.name=Impact test", "-c", "user.email=fixture@example.invalid", ...args,
  ], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  function write(path, contents) {
    const out = join(root, path);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, contents);
  }
  function commit() {
    git("add", ".");
    git("commit", "-qm", "Synthetic tree");
    return git("rev-parse", "HEAD");
  }
  try {
    git("init", "-q");
    for (const path of [
      "src/battle-core/kernel.ts", "src/idlearmy/battle/deployment.ts", "src/idlearmy/battle/runtime.ts",
      "src/idlearmy/battle/army-battle.ts", "src/expedition/battle/simulation.ts",
      "src/expedition/battle/engine.ts", "src/expedition/battle/expedition-kernel.ts",
      "src/idlearmy/sandbox/renderer-port.ts", "tests/r002-boundaries.test.ts", "scripts/r002-battle-trace.ts",
    ]) write(path, "export {};");
    write("src/battle-core/simulation.ts", 'export { health } from "./health";');
    write("src/battle-core/health.ts", "export const health = 3;");
    write("src/main.ts", 'import("./entry");');
    write("src/entry.ts", "export const id = 1;");
    write(".gitattributes", "docs/checked.txt -text\n");
    write("docs/checked.txt", "evidence\r\n");
    write("package-lock.json", JSON.stringify({ packages: {} }));
    const ids = ["R001", "R002"];
    const master = { tasks: ids.map((id, index) => ({
      id, reviewType: "CHATGPT", dependencies: index ? ["R001"] : [],
      criteria: ["A", "B"].map((letter) => ({ id: id + "-" + letter, description: "fixture" })),
    })) };
    const entries = ids.map((id) => ({
      id, criteria: master.tasks.find((t) => t.id === id).criteria.map(({ id }) => ({
        id, evidence: id === "R001-A" ? ["docs/checked.txt"] : [],
      })),
      files: [], evidence: [], testRuns: [],
      reviews: { CHATGPT: id === "R001" ? "REVALIDATION_REQUIRED" : "PENDING_REVIEW", MANUAL: "NOT_REVIEWED" },
    }));
    write("MASTER_CHECKLIST.md", "\x60\x60\x60json\n" + JSON.stringify(master) + "\n\x60\x60\x60\n");
    write("DEV_STATUS.json", JSON.stringify({ tasks: entries }));
    const base = commit();
    const state = { master, status: { tasks: entries.map((entry) => ({
      ...entry, version: { commit: base }, testing: "PASSED",
    })), reviews: [{
      id: "synthetic-history", taskId: "R001", channel: "CHATGPT", result: "APPROVED",
      version: { commit: base, digest: "e".repeat(64) }, criteria: entries[0].criteria,
    }] } };
    run({ root, write, commit, base, state });
  } finally {
    assert.ok(resolve(root).startsWith(resolve(parent) + sep + ".test-impact-"));
    rmSync(root, { recursive: true, force: true });
  }
}

test("shadow keeps even a green-test historical approval separate, and never rewrites managed state", () =>
  fixture(({ root, write, commit, base, state }) => {
    write("docs/unrelated.txt", "new page");
    const candidate = commit();
    const checked = readFileSync(join(root, "DEV_STATUS.json"), "utf8");
    const report = assessReviewImpact(root, state);
    assert.equal(report.mode, "SHADOW_ONLY");
    assert.equal(report.candidate, candidate);
    assert.equal(report.tasks[0].baseline, base);
    assert.equal(report.tasks[0].history[0].version.digest, "e".repeat(64));
    assert.equal(report.tasks[0].officialWorkspaceStatus.CHATGPT, "REVALIDATION_REQUIRED");
    assert.equal(report.tasks[1].officialWorkspaceStatus.CHATGPT, "PENDING_REVIEW");
    assert.equal(report.tasks[1].basis, "REGISTERED_UNAPPROVED_BASELINE");
    assert.ok(report.tasks.every((row) => row.criteria.every((c) => c.outcome === "NO_CHANGE_DETECTED")));
    assert.equal(readFileSync(join(root, "DEV_STATUS.json"), "utf8"), checked);
    assert.equal(state.status.tasks[0].reviews.CHATGPT, "REVALIDATION_REQUIRED");
  }));

test("a transitive type import change is direct scope impact with a concrete path", () =>
  fixture(({ root, write, commit, state }) => {
    write("src/battle-core/health.ts", 'export type Health = import("./limit").Health;');
    write("src/battle-core/limit.ts", "export type Health = number;");
    commit();
    const result = criterion(assessReviewImpact(root, state), "R002-A");
    assert.equal(result.outcome, "DIRECT_CHANGE");
    assert.deepEqual(result.changes.find((c) => c.path.endsWith("/limit.ts")), {
      path: "src/battle-core/limit.ts", change: "ADDED",
      via: ["src/battle-core/simulation.ts", "src/battle-core/health.ts", "src/battle-core/limit.ts"],
    });
  }));

test("only a changed consumed contract propagates; the workflow edge does not", () =>
  fixture(({ root, write, commit, state }) => {
    write("docs/checked.txt", "evidence\n");
    const evidenceOnly = commit();
    const first = assessReviewImpact(root, state);
    assert.equal(criterion(first, "R001-A").outcome, "DIRECT_CHANGE");
    assert.equal(criterion(first, "R002-A").outcome, "NO_CHANGE_DETECTED");
    assert.equal(criterion(first, "R002-B").outcome, "NO_CHANGE_DETECTED");
    assert.deepEqual(first.tasks[1].workflowDependencies, ["R001"]);
    write("src/entry.ts", "export const id = 2;");
    commit();
    const second = assessReviewImpact(root, state, { base: evidenceOnly });
    const r002 = criterion(second, "R002-B");
    assert.equal(criterion(second, "R001-B").outcome, "DIRECT_CHANGE");
    assert.equal(r002.outcome, "TECHNICAL_DEPENDENCY_CHANGE");
    assert.equal(r002.technicalDependencies[0].from, "R001-B");
    assert.deepEqual(r002.technicalDependencies[0].changes[0].via, ["src/main.ts", "src/entry.ts"]);
  }));

test("unresolved runtime imports are conservative even on identical trees", () =>
  fixture(({ root, write, commit, state }) => {
    write("src/idlearmy/battle/runtime.ts", "export const load = (key) => import(key);");
    const sha = commit();
    const r = assessReviewImpact(root, state, { base: sha });
    assert.equal(criterion(r, "R002-A").outcome, "UNKNOWN_REVALIDATION");
    assert.ok(criterion(r, "R002-A").warnings.some((w) => w.includes("動態來源")));
    assert.equal(r.tasks[1].officialWorkspaceStatus.CHATGPT, "PENDING_REVIEW");
  }));

test("a moved module reports deleted and added paths; a dirty file is not a committed candidate", () =>
  fixture(({ root, write, commit, base, state }) => {
    rmSync(join(root, "src/battle-core/health.ts"));
    write("src/battle-core/hp.ts", "export const health = 3;");
    write("src/battle-core/simulation.ts", 'export { health } from "./hp";');
    const next = commit();
    write("src/battle-core/hp.ts", "export const health = 4;");
    const pinned = assessReviewImpact(root, state, { base, candidate: base });
    assert.equal(pinned.worktreeDirty, true);
    assert.equal(pinned.candidate, base);
    assert.equal(pinned.officialWorkspaceHead, next);
    assert.equal(criterion(pinned, "R002-A").outcome, "NO_CHANGE_DETECTED");
    const report = assessReviewImpact(root, state);
    const changes = criterion(report, "R002-A").changes;
    assert.ok(changes.some((c) => c.path.endsWith("/health.ts") && c.change === "DELETED"));
    assert.ok(changes.some((c) => c.path.endsWith("/hp.ts") && c.change === "ADDED"));
    assert.throws(() => assessReviewImpact(root, state, { candidate: "--all" }), /完整 Git commit SHA/);
  }));

test("dashboard renders shadow labels separately from official totals", () => {
  const { master, status } = readWorkspace(repo, { allowStale: true });
  const html = makeDashboard(master, status, { mode: "SHADOW_ONLY", candidate: "f".repeat(40), tasks: [] });
  assert.match(html, /驗收影響影子試行/);
  assert.match(html, /正式驗收或開工閘門/);
  assert.match(html, /"mode":"SHADOW_ONLY"/);
});

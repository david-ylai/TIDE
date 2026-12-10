/* global structuredClone */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { test } from "node:test";
import { dashboardData, SOURCE_SCOPE, validate } from "./model.mjs";
import { checkText, digest, exportReview, head, importReview, readArtifact, readWorkspace,
  verifyCandidate } from "./workspace.mjs";
import { makeDashboard } from "./dashboard.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const empty = () => [{ schemaVersion: 1, baseline: "MISSING_SOURCE", source: null, expectedCount: 174, tasks: [] },
  { schemaVersion: 1, tasks: [], reviews: [] }];

test("the adopted baseline preserves the supplied order and requires recorded adoption", () => {
  const { master, status } = readWorkspace(root);
  assert.equal(master.baseline, "ESTABLISHED");
  assert.equal(master.source.adoption.authority, "USER");
  assert.equal(master.tasks.length, 174);
  assert.equal(master.tasks[0].id, "R001");
  assert.equal(master.tasks.at(-1).id, "R174");
  assert.equal(dashboardData(master, status).established, true);
  const noAdoption = structuredClone(master);
  delete noAdoption.source.adoption;
  assert.match(validate(noAdoption, status).join("\n"), /缺少使用者採用/);
  const changed = structuredClone(master);
  changed.tasks[0].description += " changed";
  assert.throws(() => verifyCandidate(changed, readArtifact(root, master.source.path)), /原文不一致/);
  const reorder = structuredClone(master);
  [reorder.tasks[0], reorder.tasks[1]] = [reorder.tasks[1], reorder.tasks[0]];
  assert.throws(() => verifyCandidate(reorder, readArtifact(root, master.source.path)), /重排/);
});

test("checks missing IDs, duplicate IDs, illegal states, unknown and cyclic dependencies", () => {
  const { master, status } = readWorkspace(root);
  master.tasks[0].dependencies = ["R002", "R999"];
  status.tasks[0].testing = "YES";
  status.tasks[1] = structuredClone(status.tasks[0]);
  const messages = validate(master, status).join("\n");
  for (const failure of [/未知依賴 R999/, /循環依賴/, /重複 ID R001/, /不合法/, /缺少狀態紀錄/])
    assert.match(messages, failure);
});

test("does not treat an empty or partial list as a formal baseline", () => {
  const [master, status] = empty();
  assert.deepEqual(validate(master, status), []);
  assert.equal(dashboardData(master, status).established, false);
  master.baseline = "ESTABLISHED";
  assert.match(validate(master, status).join("\n"), /174/);
});

test("adopting the baseline does not create approvals or approve draft task specifications", () => {
  const { master, status } = readWorkspace(root);
  status.reviews = [];
  status.tasks[0].reviews.CHATGPT = "APPROVED";
  assert.match(validate(master, status).join("\n"), /外部驗收紀錄/);
  master.baseline = "DRAFT";
  master.tasks[0].specificationStatus = "DRAFT";
  assert.match(validate(master, status).join("\n"), /不得正式通過/);
});

test("a user-confirmed dialogue needs a review source and commit, not a digest or allowNext", () => {
  const { master, status } = readWorkspace(root);
  const entry = status.tasks[0];
  const record = {
    id: "synthetic-dialogue", taskId: entry.id, channel: "CHATGPT", reviewer: "ChatGPT",
    sourceType: "CONVERSATION", confirmedBy: "USER", date: "2026-12-10",
    source: "fixture: explicit ChatGPT pass relayed by the user",
    version: { label: entry.version.label, commit: entry.version.commit },
    result: "APPROVED", summary: "User confirmed the external pass", fixes: [],
    criteria: entry.criteria.map((c) => ({ id: c.id, result: "PASS", note: "fixture", evidence: c.evidence })),
  };
  status.reviews.push(record);
  entry.reviews.CHATGPT = "APPROVED";
  assert.deepEqual(validate(master, status), []);
  assert.equal(dashboardData(master, status).rows[0].approved, true);
  const missingConfirmation = structuredClone(status);
  delete missingConfirmation.reviews.at(-1).confirmedBy;
  assert.match(validate(master, missingConfirmation).join("\n"), /驗收來源、版本/);
  const noCommit = structuredClone(status);
  delete noCommit.reviews.at(-1).version.commit;
  assert.match(validate(master, noCommit).join("\n"), /驗收來源、版本/);
  const noEvidence = structuredClone(status);
  noEvidence.reviews.at(-1).criteria[0].evidence = [];
  assert.match(validate(master, noEvidence).join("\n"), /無效驗收子條件/);
});

test("offline dashboard encodes user data, without executable markup from a name", () => {
  const { master, status } = readWorkspace(root);
  master.tasks[0].name = status.tasks[0].name = "</script><img src=x>";
  const html = makeDashboard(master, status);
  assert.doesNotMatch(html, /<img src=x>/);
  assert.match(html, /\\u003c\/script>/);
  assert.match(html, /正式清單尚未完整建立/);
});

test("value and file controls reject secrets and escapes", () => {
  assert.throws(() => checkText("value=" + "gh" + "p_" + "z".repeat(24), "secret marker"), /敏感/);
  assert.throws(() => readArtifact(root, "docs/../AGENTS.md"), /不允許/);
  assert.throws(() => readArtifact(root, ".git/config"), /不允許/);
  assert.throws(() => readArtifact(root, "docs/sprite.glb"), /文字/);
});

function verifyReceipt(scoped) {
  const dir = mkdtempSync(join(root, "scripts", "dev-control", ".test-control-"));
  const git = (...args) => execFileSync("git", ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args],
    { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const write = (path, content) => {
    const target = join(dir, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content, "utf8");
  };
  const json = (path, obj) => write(path, JSON.stringify(obj));
  try {
    const { master, status } = readWorkspace(root);
    status.reviews = [];
    if (scoped) {
      git("init", "-q");
      write("src/verify.ts", "export const smallProof = 1;");
      write("src/irrelevant.ts", "unrelated-marker");
      write(".gitignore", "/review_output/\n");
      git("add", "src", ".gitignore");
      git("commit", "-qm", "Tested source");
    }
    const receiptCommit = head(scoped ? dir : root);
    const task = master.tasks[0], entry = status.tasks[0];
    master.baseline = "ESTABLISHED"; // Synthetic test only; never used by the real workspace.
    master.source = { path: "docs/source.txt", sha256: digest("test source"), version: "test fixture" };
    for (const t of master.tasks) t.specificationStatus = "CONFIRMED";
    for (const s of status.tasks) {
      s.files = [];
      s.evidence = [];
      s.reviews = { CHATGPT: "NOT_REVIEWED", MANUAL: "NOT_REVIEWED" };
    }
    entry.files = [{ path: "src/verify.ts", symbols: ["smallProof"] }];
    const proof = scoped ? "docs/dev-control/proof.txt" : "docs/proof.txt";
    if (scoped) master.source.path = "docs/dev-control/source.txt";
    entry.evidence = [proof];
    entry.testing = "PASSED";
    entry.version = { label: "0.0.0-test", commit: receiptCommit };
    if (scoped) entry.version.sourceScope = SOURCE_SCOPE;
    entry.testRuns = [{ command: "test fixture", result: "PASS", evidence: [proof] }];
    entry.criteria = entry.criteria.map((c) => ({ ...c, testing: "PASSED", evidence: [proof] }));
    write(master.source.path, "test source");
    write("src/verify.ts", "export const smallProof = 1;");
    write("src/irrelevant.ts", "unrelated-marker");
    write(proof, "test output");
    write("NEXT_TASK.md", "No authorization");
    write("REVIEW_REPORT.md", "No previous report");
    write("MASTER_CHECKLIST.md", "```json\n" + JSON.stringify(master) + "\n```\n");
    json("DEV_STATUS.json", status);
    if (scoped) {
      git("add", ".");
      git("commit", "-qm", "Management notes only");
      assert.notEqual(head(dir), receiptCommit);
    }
    const path = exportReview(dir, readWorkspace(dir), "task", task.id);
    const data = readFileSync(path, "utf8");
    assert.match(data, /smallProof/);
    assert.doesNotMatch(data, /unrelated-marker|R174/);
    const version = JSON.parse(data.match(/## 驗收版本：R001\n\n\x60\x60\x60json\n([\s\S]+?)\n\x60\x60\x60/)[1]);
    assert.equal(version.reviewable, true);
    assert.equal(version.commit, receiptCommit);
    delete version.reviewable;
    const receipt = { id: "fixture-review", taskId: task.id, channel: "CHATGPT", reviewer: "fixture",
      source: "test input only", date: "2026-12-09", version, result: "APPROVED",
      summary: "Synthetic receipt for validation", fixes: [], allowNext: true,
      criteria: task.criteria.map((c) => ({ id: c.id, result: "PASS", note: "checked", evidence: [proof] })) };
    const receiptPath = scoped ? "docs/dev-control/result.json" : "docs/result.json";
    json(receiptPath, { ...receipt, criteria: receipt.criteria.slice(1) });
    assert.throws(() => importReview(dir, readWorkspace(dir), receiptPath), /缺少驗收子條件/);
    json(receiptPath, { ...receipt, version: { ...version, digest: "a".repeat(64) } });
    assert.throws(() => importReview(dir, readWorkspace(dir), receiptPath), /目前版本不符/);
    json(receiptPath, receipt);
    if (scoped) {
      write("src/new.ts", "untracked source");
      assert.throws(() => importReview(dir, readWorkspace(dir), receiptPath), /目前版本不符/);
      rmSync(join(dir, "src/new.ts"));
      write("src/irrelevant.ts", "staged change");
      git("add", "src/irrelevant.ts");
      write("src/irrelevant.ts", "unrelated-marker");
      assert.throws(() => importReview(dir, readWorkspace(dir), receiptPath), /目前版本不符/);
      git("add", "src/irrelevant.ts");
      write(proof, "modified evidence");
      assert.throws(() => importReview(dir, readWorkspace(dir), receiptPath), /目前版本不符/);
      write(proof, "test output");
    }
    importReview(dir, readWorkspace(dir), receiptPath);
    assert.equal(readWorkspace(dir).status.tasks[0].reviews.CHATGPT, "APPROVED");
    assert.throws(() => importReview(dir, readWorkspace(dir), receiptPath), /ID 已存在/);
    assert.equal(readFileSync(join(dir, "NEXT_TASK.md"), "utf8"), "No authorization");
    if (scoped) {
      git("add", "DEV_STATUS.json", receiptPath);
      git("commit", "-qm", "Record review management only");
      assert.equal(readWorkspace(dir).status.tasks[0].reviews.CHATGPT, "APPROVED");
      write("src/irrelevant.ts", "committed change");
      git("add", "src/irrelevant.ts");
      git("commit", "-qm", "Change previously tested source");
    } else write("src/verify.ts", "export const smallProof = 2;");
    const after = readWorkspace(dir).status;
    assert.equal(after.tasks[0].reviews.CHATGPT, "APPROVED");
    assert.equal(after.reviews[0].result, "APPROVED");
    assert.deepEqual(after.reviews[0].version, version);
  } finally {
    assert.ok(resolve(dir).startsWith(resolve(root, "scripts", "dev-control") + sep + ".test-control-"));
    rmSync(dir, { recursive: true, force: true });
  }
}

test("legacy optional import validates the digest but later edits do not cancel approval", () => verifyReceipt(false));
test("legacy optional import rejects drift before registration without later invalidating the recorded result", () => verifyReceipt(true));

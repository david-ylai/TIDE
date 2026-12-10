/* global Buffer, process */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { TextDecoder } from "node:util";
import { CHANNELS, readChecklist, reviewErrors, SOURCE_SCOPE, validate } from "./model.mjs";

const maxFileBytes = 192 * 1024;
const maxBundleBytes = 1024 * 1024;
const skip = /(?:^|\/)(?:node_modules|dist|coverage|archives|review_output|user-data|secrets?|credentials?|cache)(?:\/|$)/i;
const riskyName = /(?:^|[/._-])(?:secret|credentials?|passwords?|api[-_]?key|access[-_]?token|id_rsa)(?:[/._-]|$)/i;
const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\b(?:gh[pousr]_[a-zA-Z0-9]{20,}|github_pat_[\w]{25,}|AKIA[A-Z0-9]{16}|sk-[\w-]{20,})\b/,
  /(?:api[_-]?key|client[_-]?secret|access[_-]?token|password)["']?\s*[:=]\s*["'][^"'\r\n]{8,}["']/i,
  /https?:\/\/[^\s/:]+:[^\s/@]+@/i,
];
const rootAllowed = new Set(["MASTER_CHECKLIST.md", "DEV_STATUS.json", "NEXT_TASK.md", "REVIEW_REPORT.md",
  "AGENTS.md", "README.md", "DEVELOPMENT_PROGRESS.md", "package.json", "tsconfig.json", "vite.config.ts",
  "vitest.config.ts", "index.html", "eslint.config.js"]);
export const digest = (input) => createHash("sha256").update(input).digest("hex");
export const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Taipei" }).format(new Date());

export function checkText(text, label, limit = maxFileBytes) {
  if (Buffer.byteLength(text) > limit || text.includes("\u0000")) throw new Error("過大或非文字檔：" + label);
  if (secretPatterns.some((p) => p.test(text))) throw new Error("偵測到疑似敏感資料，不匯出或匯入：" + label);
  return text;
}

function pathFor(root, path, source = false) {
  if (typeof path !== "string" || /[\\:]/.test(path) || [...path].some((c) => c.charCodeAt(0) < 32) || isAbsolute(path) ||
      path.split("/").some((part) => !part || part.startsWith(".") || part.trim() !== part) ||
      skip.test(path) || riskyName.test(path) ||
      (!rootAllowed.has(path) && !/^(src|tests|scripts|docs|artifacts)\//.test(path)))
    throw new Error("不允許的專案相對路徑：" + path);
  if (!source && !/\.(?:md|json|ts|mjs|js|css|html|txt|log|csv|ya?ml)$/i.test(path))
    throw new Error("只接受指定的文字類型：" + path);
  const full = join(root, path);
  let parent = root;
  for (const part of path.split("/")) {
    parent = join(parent, part);
    if (existsSync(parent) && lstatSync(parent).isSymbolicLink())
      throw new Error("不接受符號連結或接合路徑：" + path);
  }
  if (existsSync(full)) {
    const location = relative(root, realpathSync(full));
    if (isAbsolute(location) || location.split(/[\\/]/)[0] === "..")
      throw new Error("路徑超出工作區：" + path);
  }
  return full;
}

export function readArtifact(root, path, { deleted = false, limit = maxFileBytes, preserveBom = false } = {}) {
  const full = pathFor(root, path);
  if (!existsSync(full) && deleted) return null;
  const stat = lstatSync(full);
  if (!stat.isFile() || stat.size > limit) throw new Error("過大或非一般檔案：" + path);
  return checkText(new TextDecoder("utf-8", { fatal: true, ignoreBOM: preserveBom }).decode(readFileSync(full)), path, limit);
}

const git = (root, args) => execFileSync("git", ["--no-optional-locks", ...args],
  { cwd: root, encoding: "utf8", maxBuffer: maxBundleBytes + 1024 });
export const head = (root) => git(root, ["rev-parse", "HEAD"]).trim();
const managementPathspec = [".", ...[
  "AGENTS.md", "MASTER_CHECKLIST.md", "DEV_STATUS.json", "DEV_DASHBOARD.html", "NEXT_TASK.md", "REVIEW_REPORT.md",
  "docs/dev-control", "scripts/dev-control.mjs", "scripts/dev-control",
].map((path) => ":(exclude,top,literal)" + path)];

function sourceMatches(root, version) {
  if (!version) return false;
  if (version.sourceScope === undefined) return head(root) === version.commit;
  if (version.sourceScope !== SOURCE_SCOPE) return false;
  try {
    git(root, ["merge-base", "--is-ancestor", version.commit, "HEAD"]);
    const diff = ["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--name-only"];
    // Compare committed, staged, and working files separately so one layer cannot mask another.
    for (const layer of [["HEAD"], ["--cached"], []])
      if (git(root, [...diff, ...layer, version.commit, "--", ...managementPathspec]).length) return false;
    return !git(root, ["ls-files", "--others", "--exclude-standard", "--", ...managementPathspec]).length;
  } catch {
    return false;
  }
}
function fail(errors) {
  if (errors.length) throw new Error(errors.join("\n"));
}

export function readWorkspace(root, { allowStale = false } = {}) {
  const master = readChecklist(readFileSync(pathFor(root, "MASTER_CHECKLIST.md"), "utf8"));
  const status = JSON.parse(readFileSync(pathFor(root, "DEV_STATUS.json"), "utf8"));
  fail(validate(master, status));
  if (master.source) {
    const full = pathFor(root, master.source.path, true);
    if (!lstatSync(full).isFile() || digest(readFileSync(full)) !== master.source.sha256.toLowerCase())
      throw new Error("正式原表與宣告的 SHA-256 不一致");
    if (master.baseline === "DRAFT" || master.source.format === "RECONSTRUCTED_174")
      verifyCandidate(master, readFileSync(full, "utf8"));
  }
  for (const entry of status.tasks) {
    for (const f of entry.files) pathFor(root, f.path);
    for (const path of evidencePaths(entry)) pathFor(root, path);
  }
  for (const review of status.reviews)
    for (const path of review.criteria.flatMap((c) => c.evidence)) pathFor(root, path);
  const stale = staleApprovals(root, master, status);
  if (!allowStale) fail(stale.map((s) => s.id + "/" + s.channel + "：" + s.reason + "；請先執行 revalidate"));
  return { master, status, stale };
}

export function verifyCandidate(master, raw) {
  const phases = [];
  const records = [];
  let phase;
  for (const line of raw.split(/\r?\n/)) {
    const header = /^(PHASE \d+)｜(V[\d.]+) (.+)（(\d+)個）$/.exec(line);
    if (header) {
      phase = { id: header[1], version: header[2], module: header[3], count: Number(header[4]), acceptance: "" };
      phases.push(phase);
    } else if (line.startsWith("階段驗收：")) phase.acceptance = line.slice("階段驗收：".length).trim();
    else if (/^R\d{3}\t/.test(line)) {
      const [id, name, description] = line.split("\t");
      records.push({ id, name, description, phase: phase.id, module: phase.module, targetVersion: phase.version });
    }
  }
  if (records.length !== master.expectedCount || phases.some((p) =>
    records.filter((r) => r.phase === p.id).length !== p.count || !p.acceptance))
    throw new Error("候選原文的節點或階段筆數不一致");
  if (JSON.stringify(phases) !== JSON.stringify(master.phases)) throw new Error("候選階段規格與原文不一致");
  for (const [i, row] of records.entries()) {
    const t = master.tasks[i];
    if (row.id !== "R" + String(i + 1).padStart(3, "0") ||
        Object.keys(row).some((key) => row[key] !== t?.[key]))
      throw new Error("候選節點被重排或原文不一致：" + row.id);
  }
}

function evidencePaths(entry) {
  return [...new Set([...entry.evidence, ...entry.criteria.flatMap((c) => c.evidence),
    ...entry.testRuns.flatMap((t) => t.evidence)])].sort();
}

function snapshot(root, task, entry, reviewPaths = []) {
  const evidenceSet = new Set(evidencePaths(entry));
  const evidence = [...new Set([...evidenceSet, ...reviewPaths])].sort();
  const files = entry.files.map((f) => f.path).sort();
  const blobs = new Map();
  for (const path of [...new Set([...files, ...evidence])])
    blobs.set(path, readArtifact(root, path, { deleted: !evidence.includes(path),
      preserveBom: Boolean(entry.version?.sourceScope && evidenceSet.has(path)) }));
  const signature = digest(JSON.stringify({ task, label: entry.version?.label ?? task.targetVersion,
    ...(entry.version?.sourceScope ? { anchor: entry.version.commit, sourceScope: entry.version.sourceScope,
      criteria: entry.criteria, testRuns: entry.testRuns, files: entry.files } : {}),
    contents: [...blobs].map(([path, body]) => [path, body === null ? null : digest(
      entry.version?.sourceScope && !evidenceSet.has(path) ? body.replaceAll("\r\n", "\n") : body)]) }));
  return { files, blobs, signature };
}

function externalPaths(review) {
  return review.criteria.flatMap((c) => c.evidence);
}

export function staleApprovals(root, master, status) {
  const entries = new Map(status.tasks.map((s) => [s.id, s]));
  const out = [];
  for (const task of master.tasks) {
    const entry = entries.get(task.id);
    for (const channel of CHANNELS) {
      if (entry.reviews[channel] !== "APPROVED") continue;
      const review = status.reviews.findLast((r) => r.taskId === task.id && r.channel === channel);
      try {
        if (entry.version?.sourceScope && (entry.version.commit !== review.version.commit ||
            !sourceMatches(root, entry.version))) {
          out.push({ id: task.id, channel, reason: "受審原始碼已變更或無法核對" });
          continue;
        }
        if (snapshot(root, task, entry, externalPaths(review)).signature === review.reviewedDigest) continue;
        out.push({ id: task.id, channel, reason: "規格、程式或證據已變更" });
      } catch {
        out.push({ id: task.id, channel, reason: "原驗收的程式或證據已無法核對" });
      }
    }
  }
  return out;
}

function atomicWrite(path, text) {
  const temp = path + "." + process.pid + ".tmp";
  writeFileSync(temp, text, { encoding: "utf8", flag: "wx" });
  try { renameSync(temp, path); }
  finally { if (existsSync(temp)) rmSync(temp); }
}

function writeStatus(root, status) {
  atomicWrite(join(root, "DEV_STATUS.json"), JSON.stringify(status, null, 2) + "\n");
}

export function revalidate(root, workspace) {
  for (const { id, channel } of workspace.stale) {
    const entry = workspace.status.tasks.find((s) => s.id === id);
    entry.reviews[channel] = "REVALIDATION_REQUIRED";
    entry.updatedAt = today();
  }
  if (workspace.stale.length) writeStatus(root, workspace.status);
  return workspace.stale;
}

export function importReview(root, workspace, receiptPath) {
  const receipt = JSON.parse(readArtifact(root, receiptPath));
  const task = workspace.master.tasks.find((t) => t.id === receipt?.taskId);
  if (!task) throw new Error("驗收指定的 Task ID 不在正式清單");
  const entry = workspace.status.tasks.find((s) => s.id === task.id);
  if (workspace.status.reviews.some((r) => r.id === receipt.id)) throw new Error("驗收紀錄 ID 已存在");
  fail(reviewErrors(receipt, task, entry));
  if (receipt.result === "APPROVED" && workspace.master.baseline !== "ESTABLISHED")
    throw new Error("正式 174 節點尚未核齊，不匯入通過結論");
  if (!entry.version || receipt.version.label !== entry.version.label ||
      receipt.version.commit !== entry.version.commit || !sourceMatches(root, entry.version) ||
      receipt.version.digest !== snapshot(root, task, entry).signature)
    throw new Error("驗收與目前版本不符；請重新匯出對應版本");
  const recorded = { ...receipt, receivedAt: today(),
    reviewedDigest: snapshot(root, task, entry, externalPaths(receipt)).signature };
  entry.reviews[receipt.channel] = receipt.result;
  entry.updatedAt = today();
  workspace.status.reviews.push(recorded);
  fail(validate(workspace.master, workspace.status));
  writeStatus(root, workspace.status);
  return recorded;
}

const managementFiles = ["MASTER_CHECKLIST.md", "NEXT_TASK.md", "REVIEW_REPORT.md", "AGENTS.md",
  "docs/dev-control/INITIAL_INVENTORY.md", "docs/dev-control/MANAGEMENT_VALIDATION.md", "docs/dev-control/USAGE.md",
  "docs/dev-control/R002_IMPLEMENTATION_PLAN.md",
  "scripts/dev-control.mjs", "scripts/dev-control/model.mjs", "scripts/dev-control/workspace.mjs",
  "scripts/dev-control/dashboard.mjs", "scripts/dev-control/management.test.mjs", "scripts/dev-control/audit-dashboard.mjs"];
const fence = (text, kind = "") => {
  const delimiter = "`".repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return delimiter + kind + "\n" + text + "\n" + delimiter;
};
const jsonBlock = (v) => fence(JSON.stringify(v, null, 2), "json");

export function exportReview(root, { master, status }, selector, value, base) {
  const commit = head(root);
  if (base && !/^[a-f0-9]{7,40}$/i.test(base)) throw new Error("--base 必須是 Git commit hash");
  const diffBase = base ? git(root, ["rev-parse", "--verify", base + "^{commit}"]).trim() : commit;
  const dirty = Boolean(git(root, ["status", "--porcelain"]));
  const dossier = ["management", "candidate", "baseline"].includes(selector);
  const tasks = dossier ? [] : master.tasks.filter((t) =>
    selector === "task" ? t.id === value : t.phase === value);
  if (!dossier && !tasks.length) throw new Error("沒有匹配的正式節點");
  if (selector === "candidate" && master.baseline !== "DRAFT") throw new Error("目前沒有 DRAFT 候選基準");
  if (selector === "baseline" && master.baseline !== "ESTABLISHED") throw new Error("正式基準尚未建立");
  const set = new Set(tasks.map((t) => t.id));
  const previous = status.reviews.filter((r) => set.has(r.taskId));
  const entries = status.tasks.filter((s) => set.has(s.id));
  const sections = ["# IDLEARMY｜外部驗收資料包", "產出日期：" + today(),
    "Git HEAD：" + commit, "差異起點：" + diffBase, "工作區有未提交修改：" + (dirty ? "是" : "否"),
    "用途：提供證據，並非 ChatGPT 或人工已驗收。僅匯出下列範圍，分享前仍需人工確認。"];
  const contents = new Map();
  const diffPaths = new Set();
  if (selector === "candidate" || selector === "baseline") {
    sections.push("## 範圍", selector === "baseline"
      ? "正式開發基準與架構；不代表節點規格、功能驗收或開發授權。"
      : "DRAFT 候選清單與架構，原表尚未取得；不批准任何節點。",
      "## 待審議題", "請檢查原文與階段、依賴與子條件、初始實作判斷，以及個別待確認規格。");
    for (const path of ["MASTER_CHECKLIST.md", "DEV_STATUS.json", master.source.path, "NEXT_TASK.md",
      "REVIEW_REPORT.md", "docs/dev-control/INITIAL_INVENTORY.md", "docs/dev-control/MANAGEMENT_VALIDATION.md",
      "src/main.ts", "src/idlearmy/battle/army-battle.ts", "src/idlearmy/battle/deployment.ts",
      "src/idlearmy/battle/outcome.ts", "src/expedition/battle/simulation.ts",
      "tests/idlearmy-foundation.test.ts", "tests/idlearmy-melee-terrain.test.ts"])
      contents.set(path, readArtifact(root, path, { limit: maxBundleBytes }));
  } else if (selector === "management") {
    sections.push("## 範圍", "開發總控管理系統；不對應任一正式遊戲節點。",
      "匯入基準：" + master.baseline + "，匯入 " + master.tasks.length + "/" + master.expectedCount,
      "## 狀態摘要", jsonBlock({ baseline: master.baseline, tasks: status.tasks.length, reviews: status.reviews.length }),
      "## 待審議題", "採用清單及驗收管理工具均不等於啟用遊戲開發節點。");
    for (const path of managementFiles) {
      // Once task data exists, don't attach the whole formal list to a management review.
      if (path === "MASTER_CHECKLIST.md" && master.tasks.length) continue;
      contents.set(path, readArtifact(root, path));
      diffPaths.add(path);
    }
  } else {
    sections.push("## 本次節點", jsonBlock(tasks), "## 狀態與測試紀錄", jsonBlock(entries),
      "## 歷史外部驗收", jsonBlock(previous));
    for (const task of tasks) {
      const entry = entries.find((s) => s.id === task.id);
      const snap = snapshot(root, task, entry);
      sections.push("## 驗收版本：" + task.id, jsonBlock({
        label: entry.version?.label ?? task.targetVersion, commit: entry.version?.commit ?? commit,
        digest: snap.signature, reviewable: sourceMatches(root, entry.version),
      }));
      if (entry.version?.sourceScope)
        sections.push("`commit` 是受審程式基準，不是打包時的 Git HEAD；管理檔之外的來源須與基準相同，所列規格與證據另以 digest 綁定。程式摘錄的 CRLF 以 LF 計算，原始證據保留位元組。");
      for (const [path, content] of snap.blobs) contents.set(path, content);
      for (const path of snap.files) diffPaths.add(path);
    }
    for (const path of ["NEXT_TASK.md", "REVIEW_REPORT.md"]) contents.set(path, readArtifact(root, path));
  }
  if (diffPaths.size) {
    const diff = git(root, ["--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--no-renames",
      diffBase, "--", ...diffPaths]);
    if (/^Binary files .* differ$|^GIT binary patch$/m.test(diff)) throw new Error("差異含二進位檔案，不允許匯出");
    if (diff.trim()) sections.push("## 限定檔案差異", fence(diff, "diff"));
  }
  for (const [path, content] of contents)
    sections.push("## " + path, content === null ? "目前工作區未找到此檔；請檢查差異及版本。" : fence(content));
  const output = checkText(sections.join("\n\n") + "\n", "驗收資料包", maxBundleBytes);
  const directory = join(root, "review_output", "dev-control");
  if ([dirname(directory), directory].some((p) => existsSync(p) && lstatSync(p).isSymbolicLink()))
    throw new Error("驗收輸出資料夾不可為連結");
  mkdirSync(directory, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const out = resolve(directory, "REVIEW_PACKAGE-" + selector + "-" + stamp + ".md");
  writeFileSync(out, output, { encoding: "utf8", flag: "wx" });
  return out;
}

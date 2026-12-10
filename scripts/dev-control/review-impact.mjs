import { execFileSync } from "node:child_process";
import { isBuiltin } from "node:module";
import { posix } from "node:path";
import ts from "typescript";
import { CHANNELS, readChecklist } from "./model.mjs";

const probes = {
  "R001-A": ["src/battle-core/simulation.ts", "src/expedition/battle/simulation.ts", "src/idlearmy/battle/deployment.ts"],
  "R001-B": ["src/main.ts", "src/expedition/battle/engine.ts", "src/idlearmy/battle/army-battle.ts"],
  "R002-A": ["src/battle-core/simulation.ts", "src/battle-core/kernel.ts", "src/idlearmy/battle/runtime.ts",
    "src/expedition/battle/expedition-kernel.ts"],
  "R002-B": ["tests/r002-boundaries.test.ts", "scripts/r002-battle-trace.ts", "src/idlearmy/sandbox/renderer-port.ts"],
};
// This pilot edge consumes an entrypoint contract, not R001's approval state or its audit notes.
const contracts = {
  "R002-B": [{ from: "R001-B", roots: ["src/main.ts"] }],
};
const tooling = ["package.json", "package-lock.json", "tsconfig.json", "vite.config.ts", "vitest.config.ts",
  ".gitattributes", ".gitmodules", ".nvmrc", ".node-version", ".npmrc"];
const sourceFile = /\.[cm]?[jt]sx?$/;
const commitPattern = /^[0-9a-f]{40}$/i;
const reportLimit = 16;

const git = (root, args, options = {}) => execFileSync("git", ["--no-optional-locks", ...args], {
  cwd: root, stdio: ["pipe", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024, ...options,
});

function resolveCommit(root, value) {
  if (value !== undefined && !commitPattern.test(value))
    throw new Error("影子分析只接受完整 Git commit SHA");
  return git(root, ["rev-parse", "--verify", (value ?? "HEAD") + "^{commit}"], { encoding: "utf8" }).trim();
}

function treeAt(root, commit) {
  const entries = new Map();
  for (const row of git(root, ["ls-tree", "-r", "-z", commit], { encoding: "utf8" }).split("\0").filter(Boolean)) {
    const i = row.indexOf("\t");
    const [mode, type, oid] = row.slice(0, i).split(" ");
    entries.set(row.slice(i + 1), { mode, type, oid });
  }
  return entries;
}

function loadText(root, entries, cache) {
  const candidates = new Set();
  for (const [path, { mode, oid }] of entries) {
    if (!/^100[67]/.test(mode) || cache.has(oid)) continue;
    if (sourceFile.test(path) || ["MASTER_CHECKLIST.md", "DEV_STATUS.json", "package-lock.json"].includes(path))
      candidates.add(oid);
  }
  if (candidates.size) {
    const output = git(root, ["cat-file", "--batch"], { input: [...candidates].join("\n") + "\n" });
    let offset = 0;
    for (const expected of candidates) {
      const newline = output.indexOf(10, offset);
      const [oid, type, length] = output.toString("ascii", offset, newline).split(" ");
      const size = Number(length);
      if (newline < 0 || oid !== expected || type !== "blob" || !Number.isSafeInteger(size) ||
          size < 0 || output[newline + 1 + size] !== 10)
        throw new Error("無法核對 Git blob：" + expected);
      cache.set(oid, output.toString("utf8", newline + 1, newline + 1 + size));
      offset = newline + 2 + size;
    }
    if (offset !== output.length) throw new Error("Git blob 包含無法核對的額外資料");
  }
  return (path) => cache.get(entries.get(path)?.oid);
}

function snapshot(root, commit, cache) {
  const entries = treeAt(root, commit);
  const text = loadText(root, entries, cache);
  const parse = (path, decode) => {
    const body = text(path);
    try { return body === undefined ? null : decode(body); }
    catch { return null; }
  };
  return {
    entries, text,
    specs: parse("MASTER_CHECKLIST.md", readChecklist)?.tasks,
    status: parse("DEV_STATUS.json", JSON.parse)?.tasks,
    packages: parse("package-lock.json", JSON.parse)?.packages,
  };
}

function imports(path, contents) {
  const file = ts.createSourceFile(path, contents, ts.ScriptTarget.Latest, true);
  const paths = new Set(file.typeReferenceDirectives.map((d) => d.fileName));
  const warnings = [];
  for (const directive of file.referencedFiles) paths.add(directive.fileName);
  if (file.parseDiagnostics?.length) warnings.push(path + "：語法未能完整解析");
  function visit(node) {
    let specifier;
    let lookup = false;
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) specifier = node.moduleSpecifier;
    else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference))
      specifier = node.moduleReference.expression;
    else if (ts.isImportTypeNode(node)) specifier = ts.isLiteralTypeNode(node.argument) && node.argument.literal;
    else if (ts.isCallExpression(node)) {
      lookup = node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require");
      if (lookup) specifier = node.arguments[0];
      if (ts.isPropertyAccessExpression(node.expression) &&
          /^import\.meta\./.test(node.expression.getText(file))) {
        if (node.expression.name.text.startsWith("glob")) warnings.push(path + "：import.meta.glob 未解析");
      }
    } else if (ts.isNewExpression(node) && node.expression.getText(file) === "URL" &&
      node.arguments?.[1]?.getText(file) === "import.meta.url") {
      lookup = true;
      specifier = node.arguments[0];
    }
    if (specifier && ts.isStringLiteralLike(specifier)) paths.add(specifier.text);
    else if (lookup) warnings.push(path + "：動態來源未解析");
    ts.forEachChild(node, visit);
  }
  visit(file);
  return { paths, warnings };
}

function resolveLocal(path, name, entries) {
  const target = posix.normalize(posix.join(posix.dirname(path), name.split(/[?#]/, 1)[0]));
  if (target.startsWith("../")) return undefined;
  const stem = target.replace(/\.[cm]?jsx?$/, "");
  return [target, ...[".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".json"].map((ext) => stem + ext),
    ...["index.ts", "index.tsx", "index.js"].map((file) => posix.join(target, file)),
  ].find((p) => entries.has(p));
}

function walk(tree, roots, importsCache) {
  const paths = new Map();
  const warnings = new Set();
  const queue = [...new Set(roots)].map((path) => [path, [path]]);
  for (const [path, via] of queue) {
    if (paths.has(path)) continue;
    paths.set(path, via);
    const file = tree.entries.get(path);
    if (!file || !/^100[67]/.test(file.mode)) {
      warnings.add(path + "：缺少檔案或不是一般 Git blob");
      continue;
    }
    if (!sourceFile.test(path)) continue;
    const cacheKey = path + "\0" + file.oid;
    if (!importsCache.has(cacheKey)) importsCache.set(cacheKey, imports(path, tree.text(path)));
    const scan = importsCache.get(cacheKey);
    for (const warning of scan.warnings) warnings.add(warning);
    for (const name of scan.paths) {
      if (isBuiltin(name)) continue;
      if (!name.startsWith(".")) {
        const dependency = name.split("/").slice(0, name.startsWith("@") ? 2 : 1).join("/");
        if (!Object.hasOwn(tree.packages ?? {}, "node_modules/" + dependency))
          warnings.add(path + "：未解析套件或別名 " + name);
        continue;
      }
      const resolved = resolveLocal(path, name, tree.entries);
      if (!resolved) warnings.add(path + "：無法解析 " + name);
      else if (!paths.has(resolved)) queue.push([resolved, [...via, resolved]]);
    }
  }
  return { paths, warnings };
}

const findTask = (rows, id) => rows?.find((row) => row.id === id);
const evidence = (entry, id) => entry?.criteria?.find((criterion) => criterion.id === id)?.evidence ?? [];
const recipe = (entry, id) => entry && ({
  criterion: entry.criteria.find((c) => c.id === id),
  files: entry.files, evidence: entry.evidence, testRuns: entry.testRuns,
});
const compare = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

function compareScope(before, after, rootsBefore, rootsAfter, importsCache) {
  const left = walk(before, rootsBefore, importsCache);
  const right = walk(after, rootsAfter, importsCache);
  const changes = [...new Set([...left.paths.keys(), ...right.paths.keys()])].sort().flatMap((path) => {
    const from = before.entries.get(path), to = after.entries.get(path);
    if (!compare(from, to)) return [];
    return [{ path, change: !from ? "ADDED" : !to ? "DELETED" : "MODIFIED",
      via: right.paths.get(path) ?? left.paths.get(path) }];
  });
  return { changes, warnings: [...new Set([...left.warnings, ...right.warnings])].sort() };
}

function criterionImpact(id, key, before, after, reviews, importsCache) {
  const previous = findTask(before.status, id), next = findTask(after.status, id);
  const earlierSpec = findTask(before.specs, id), laterSpec = findTask(after.specs, id);
  const commonRoots = [...probes[key], ...tooling.filter((path) => before.entries.has(path) || after.entries.has(path))];
  const receiptEvidence = (commit) => reviews.filter((r) => r.version.commit === commit)
    .flatMap((r) => evidence(r, key));
  const roots = (entry, commit) => [...commonRoots, ...evidence(entry, key),
    ...receiptEvidence(commit), ...(entry?.evidence ?? []), ...(entry?.files ?? []).map((file) => file.path),
    ...(entry?.testRuns ?? []).flatMap((t) => t.evidence)];
  const { changes, warnings } = compareScope(before, after, roots(previous, before.commit),
    roots(next, after.commit), importsCache);
  if (!earlierSpec || !laterSpec) warnings.push("缺少可核對的節點規格");
  else if (compare(earlierSpec, laterSpec))
    changes.push({ path: "MASTER_CHECKLIST.md", change: "REVIEW_SPEC_CHANGED", via: [key] });
  if (!previous || !next) warnings.push("缺少可核對的證據索引");
  else if (compare(recipe(previous, key), recipe(next, key)))
    changes.push({ path: "DEV_STATUS.json", change: "REVIEW_INPUT_CHANGED", via: [key] });
  const dependencies = (contracts[key] ?? []).map(({ from, roots }) => {
    const scope = compareScope(before, after, roots, roots, importsCache);
    return { from, changeCount: scope.changes.length, changes: scope.changes.slice(0, reportLimit),
      warningCount: scope.warnings.length, warnings: scope.warnings.slice(0, reportLimit) };
  });
  const outcome = changes.length ? "DIRECT_CHANGE"
    : dependencies.some((d) => d.changeCount) ? "TECHNICAL_DEPENDENCY_CHANGE"
      : warnings.length || dependencies.some((d) => d.warningCount) ? "UNKNOWN_REVALIDATION" : "NO_CHANGE_DETECTED";
  return { id: key, outcome, changeCount: changes.length, changes: changes.slice(0, reportLimit),
    warningCount: warnings.length, warnings: warnings.slice(0, reportLimit), technicalDependencies: dependencies };
}

export function assessReviewImpact(root, { master, status, stale = [] }, { base, candidate } = {}) {
  const head = resolveCommit(root);
  const target = resolveCommit(root, candidate);
  const explicitBase = base === undefined ? undefined : resolveCommit(root, base);
  const cache = new Map(), treeCache = new Map(), importsCache = new Map();
  const read = (commit) => {
    if (!treeCache.has(commit)) treeCache.set(commit, { commit, ...snapshot(root, commit, cache) });
    return treeCache.get(commit);
  };
  const after = read(target);
  const tasks = ["R001", "R002"].map((id) => {
    const task = findTask(master.tasks, id), entry = findTask(status.tasks, id);
    if (!task || !entry) throw new Error("缺少試行節點：" + id);
    const reviews = status.reviews.filter((r) => r.taskId === id);
    const historical = reviews.map(({ id, channel, date, version, result }) => ({ id, channel, date, version, result }));
    const approved = reviews.findLast((r) => r.channel === task.reviewType && r.result === "APPROVED");
    const selected = explicitBase ?? approved?.version.commit ?? entry.version?.commit;
    const officialWorkspaceStatus = Object.fromEntries(CHANNELS.map((channel) => [channel,
      stale.some((s) => s.id === id && s.channel === channel) ? "REVALIDATION_REQUIRED" : entry.reviews[channel],
    ]));
    let criteria;
    try {
      if (!selected) throw new Error("無受審基準");
      const baseline = resolveCommit(root, selected);
      git(root, ["merge-base", "--is-ancestor", baseline, target]);
      criteria = task.criteria.map(({ id: key }) => criterionImpact(id, key, read(baseline), after, reviews, importsCache));
    } catch {
      criteria = task.criteria.map(({ id }) => ({ id, outcome: "UNKNOWN_REVALIDATION",
        warningCount: 1, warnings: ["基準、範圍或 Git 歷史無法完整核對"] }));
    }
    return { id, baseline: selected ?? null, basis: explicitBase ? "MANUAL_COMPARISON" : approved ? "HISTORICAL_RECEIPT" :
      "REGISTERED_UNAPPROVED_BASELINE", history: historical, officialWorkspaceStatus,
    workflowDependencies: task.dependencies, criteria };
  });
  return {
    mode: "SHADOW_ONLY", candidate: target, officialWorkspaceHead: head,
    worktreeDirty: Boolean(git(root, ["status", "--porcelain", "--untracked-files=normal"]).length),
    tasks,
  };
}

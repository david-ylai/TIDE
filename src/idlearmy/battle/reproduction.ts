interface ProgramIdentity {
  readonly commit: string | null;
  readonly dirty: boolean | null;
  readonly sourceHash?: string | null;
}
declare const __IDLEARMY_BUILD__: Readonly<ProgramIdentity>;

export const battleProgram = Object.freeze(typeof __IDLEARMY_BUILD__ === "undefined"
  ? { commit: null, dirty: null, sourceHash: null }
  : __IDLEARMY_BUILD__);

export function compareReplayProgram(value: unknown, running: ProgramIdentity) {
  const from = value && typeof value === "object" ? value as Partial<ProgramIdentity> : {};
  const warnings: string[] = [];
  const knownCommit = (commit: unknown) => typeof commit === "string" && /^[a-f0-9]{40,64}$/.test(commit);
  if (!knownCommit(from.commit) || !knownCommit(running.commit)) warnings.push("Program commit unknown");
  if (from.dirty === true || running.dirty === true) warnings.push("Replay source or running program has uncommitted code");
  if ((from.dirty !== false && from.dirty !== true) || running.dirty === null) warnings.push("Program cleanliness unknown");
  const same = knownCommit(from.commit) && knownCommit(running.commit) &&
    (from.sourceHash && running.sourceHash ? from.sourceHash === running.sourceHash : from.commit === running.commit);
  if (!same && knownCommit(from.commit) && knownCommit(running.commit))
    warnings.push("Program source differs or cannot be verified across commits");
  return {
    comparison: same && warnings.length === 0 ? "same-source" : "cross-version-or-unverified",
    sourceCommit: knownCommit(from.commit) ? from.commit : null,
    runningCommit: running.commit,
    warnings,
  };
}

export function canonicalBattleData(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) => {
    if (field instanceof Map || field instanceof Set) return [...field];
    if (field && typeof field === "object" && !Array.isArray(field))
      return Object.fromEntries(Object.entries(field).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    return field;
  });
}

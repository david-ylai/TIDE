declare const __IDLEARMY_BUILD__: Readonly<{ commit: string | null; dirty: boolean | null }>;

export const battleProgram = Object.freeze(typeof __IDLEARMY_BUILD__ === "undefined"
  ? { commit: null, dirty: null }
  : __IDLEARMY_BUILD__);

export function canonicalBattleData(value: unknown): string {
  return JSON.stringify(value, (_key, field: unknown) => {
    if (field instanceof Map || field instanceof Set) return [...field];
    if (field && typeof field === "object" && !Array.isArray(field))
      return Object.fromEntries(Object.entries(field).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
    return field;
  });
}

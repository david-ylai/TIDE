declare const __IDLEARMY_PLAYTEST__: { readonly playtestVersion: string; readonly summary: string } | null;

export const playtestRelease = typeof __IDLEARMY_PLAYTEST__ === "undefined" ? null : __IDLEARMY_PLAYTEST__;
